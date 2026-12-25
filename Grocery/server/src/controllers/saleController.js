const prisma = require('../config/db');
const bcrypt = require('bcryptjs');
const { processCheckout } = require('../services/saleService');
const { createAuditLog } = require('../services/auditService');
const { generateRefundNumber } = require('../utils/formatters');
const { getDateRange } = require('../utils/dateRanges');

// Process new POS checkout
exports.checkout = async (req, res, next) => {
  try {
    const { items, orderDiscount, paymentMethod, amountTendered, paymentReference, notes, offlineId, customerPhone, customerName } = req.body;

    const sale = await processCheckout({
      cashierId: req.user.id,
      userRole: req.user.role,
      items,
      orderDiscount,
      paymentMethod,
      amountTendered,
      paymentReference,
      notes,
      customerPhone,
      customerName,
      offlineId,
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: 'Transaction completed successfully.',
      data: sale,
    });
  } catch (error) {
    next(error);
  }
};

// Soft-delete sales and inventory movement history without changing product
// stock or customer/loyalty state. Related records remain recoverable.
// This is intentionally restricted to administrators at the route level.
exports.deleteAllTransactions = async (req, res, next) => {
  try {
    const deleted = await prisma.$transaction(async (tx) => {
      const deletedAt = new Date();
      const saleResult = await tx.sale.updateMany({
        where: { deletedAt: null },
        data: { deletedAt },
      });
      const inventoryResult = await tx.inventoryMovement.updateMany({
        where: { deletedAt: null },
        data: { deletedAt },
      });

      return {
        saleCount: saleResult.count,
        inventoryMovementCount: inventoryResult.count,
      };
    });

    await createAuditLog({
      userId: req.user.id,
      action: 'ALL_TRANSACTIONS_SOFT_DELETED',
      entity: 'Sale',
      details: deleted,
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message: `Archived ${deleted.saleCount} transaction${deleted.saleCount === 1 ? '' : 's'} and ${deleted.inventoryMovementCount} inventory movement${deleted.inventoryMovementCount === 1 ? '' : 's'}.`,
      data: deleted,
    });
  } catch (error) {
    next(error);
  }
};

// Developer-only recovery view for soft-deleted history.
exports.getArchivedTransactions = async (req, res, next) => {
  try {
    const [sales, inventoryMovementCount] = await Promise.all([
      prisma.sale.findMany({
        where: { deletedAt: { not: null } },
        select: {
          id: true,
          transactionNumber: true,
          totalAmount: true,
          status: true,
          createdAt: true,
          deletedAt: true,
          cashier: { select: { fullName: true, username: true } },
        },
        orderBy: { deletedAt: 'desc' },
        take: 500,
      }),
      prisma.inventoryMovement.count({ where: { deletedAt: { not: null } } }),
    ]);

    res.json({ success: true, data: { sales, inventoryMovementCount } });
  } catch (error) {
    next(error);
  }
};

// Developer-only recovery action for the soft-deleted history.
exports.restoreAllTransactions = async (req, res, next) => {
  try {
    const restored = await prisma.$transaction(async (tx) => {
      const saleResult = await tx.sale.updateMany({
        where: { deletedAt: { not: null } },
        data: { deletedAt: null },
      });
      const inventoryResult = await tx.inventoryMovement.updateMany({
        where: { deletedAt: { not: null } },
        data: { deletedAt: null },
      });
      return { saleCount: saleResult.count, inventoryMovementCount: inventoryResult.count };
    });

    await createAuditLog({
      userId: req.user.id,
      action: 'ALL_TRANSACTIONS_RESTORED',
      entity: 'Sale',
      details: restored,
      ipAddress: req.ip,
    });

    res.json({ success: true, message: 'Archived transaction and inventory history restored.', data: restored });
  } catch (error) {
    next(error);
  }
};

// Get sales transactions list with pagination and filters
exports.getSales = async (req, res, next) => {
  try {
    const { search, paymentMethod, status, startDate, endDate, limit = 50, page = 1 } = req.query;

    const where = { deletedAt: null };

    if (search && search.trim()) {
      const searchValue = search.trim();
      where.OR = [
        { transactionNumber: { contains: searchValue, mode: 'insensitive' } },
        { paymentReference: { contains: searchValue, mode: 'insensitive' } },
        { payments: { some: { referenceNo: { contains: searchValue, mode: 'insensitive' } } } },
      ];
    }
    if (paymentMethod) {
      where.paymentMethod = paymentMethod;
    }
    if (status) {
      where.status = status;
    }
    if (startDate || endDate) {
      const range = getDateRange(startDate, endDate, req.query.timezone || 'UTC');
      if (!range) return res.status(400).json({ success: false, message: 'Invalid date range.' });
      where.createdAt = { gte: range.start, lte: range.end };
    }

    const take = Math.min(parseInt(limit, 10) || 50, 100);
    const skip = ((parseInt(page, 10) || 1) - 1) * take;
    const [sales, totalCount, amountSummary, statusSummary, paymentSummary] = await Promise.all([
      prisma.sale.findMany({
        where,
        select: {
          id: true,
          transactionNumber: true,
          totalAmount: true,
          amountTendered: true,
          changeDue: true,
          paymentMethod: true,
          paymentReference: true,
          status: true,
          createdAt: true,
          cashier: {
            select: { id: true, fullName: true, username: true },
          },
          items: {
            select: { quantity: true },
          },
          payments: {
            select: { referenceNo: true },
          },
          _count: { select: { items: true, refunds: true } },
        },
        orderBy: { createdAt: 'desc' },
        take,
        skip,
      }),
      prisma.sale.count({ where }),
      prisma.sale.aggregate({ where, _sum: { totalAmount: true } }),
      prisma.sale.groupBy({ by: ['status'], where, _count: { _all: true } }),
      prisma.sale.groupBy({ by: ['paymentMethod'], where, _sum: { totalAmount: true }, _count: { _all: true } }),
    ]);

    let totalAmount = Number(amountSummary._sum.totalAmount || 0);
    if (totalAmount === 0 && totalCount > 0) {
      const legacySales = await prisma.sale.findMany({
        where,
        select: {
          totalAmount: true,
          items: { select: { lineTotal: true } },
        },
      });
      totalAmount = legacySales.reduce((sum, sale) => {
        const recordedTotal = Number(sale.totalAmount || 0);
        if (recordedTotal !== 0) return sum + recordedTotal;
        return sum + sale.items.reduce((itemTotal, item) => itemTotal + Number(item.lineTotal || 0), 0);
      }, 0);
    }

    res.json({
      success: true,
      data: {
        sales,
        total: totalCount,
        page: parseInt(page, 10) || 1,
        pages: Math.ceil(totalCount / take),
        summary: {
          totalAmount,
          completed: statusSummary.find((item) => item.status === 'COMPLETED')?._count._all || 0,
          refunded: statusSummary.filter((item) => ['REFUNDED', 'PARTIALLY_REFUNDED'].includes(item.status)).reduce((sum, item) => sum + item._count._all, 0),
          paymentMethods: paymentSummary.map((item) => ({
            method: item.paymentMethod,
            amount: item._sum.totalAmount || 0,
            count: item._count._all,
          })),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

// Get single sale by ID or Transaction Number (for receipt print / view)
exports.getSaleById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const sale = await prisma.sale.findFirst({
      where: {
        deletedAt: null,
        OR: [{ id }, { transactionNumber: id }],
      },
      include: {
        cashier: {
          select: { id: true, fullName: true, username: true },
        },
        items: {
          include: {
            product: {
              select: { id: true, name: true, unit: true },
            },
          },
        },
        payments: true,
        refunds: true,
      },
    });

    if (!sale) {
      return res.status(404).json({ success: false, message: 'Sale transaction not found.' });
    }

    const settings = await prisma.storeSettings.findFirst();

    res.json({
      success: true,
      data: {
        sale,
        store: settings,
      },
    });
  } catch (error) {
    next(error);
  }
};

// Process Refund or Return
exports.processRefund = async (req, res, next) => {
  try {
    const { saleId, reason, items, restockItems = true, managerPin } = req.body;

    if (req.user.role === 'CASHIER') {
      if (!/^\d{6}$/.test(String(managerPin || '').trim())) {
        return res.status(403).json({ success: false, message: 'A valid 6-digit Store Manager PIN is required for cashier refunds.' });
      }
      const settings = await prisma.storeSettings.findFirst({ select: { refundManagerPinHash: true } });
      if (!settings?.refundManagerPinHash || !(await bcrypt.compare(String(managerPin).trim(), settings.refundManagerPinHash))) {
        return res.status(403).json({ success: false, message: 'Invalid Store Manager PIN.' });
      }
    }

    const sale = await prisma.sale.findFirst({
      where: { id: saleId, deletedAt: null },
      include: { items: true, refunds: { select: { amount: true, itemsJson: true } } },
    });

    if (!sale) {
      return res.status(404).json({ success: false, message: 'Sale not found.' });
    }

    if (sale.status === 'REFUNDED') {
      return res.status(400).json({ success: false, message: 'This sale has already been fully refunded.' });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one item must be refunded.' });
    }

    const previouslyRefunded = new Map();
    let previouslyRefundedTotal = 0;
    for (const refund of sale.refunds) {
      previouslyRefundedTotal += Number(refund.amount);
      const refundedItems = Array.isArray(refund.itemsJson) ? refund.itemsJson : [];
      for (const refundedItem of refundedItems) {
        const quantity = parseFloat(refundedItem.quantity);
        if (Number.isFinite(quantity)) {
          previouslyRefunded.set(
            refundedItem.productId,
            (previouslyRefunded.get(refundedItem.productId) || 0) + quantity
          );
        }
      }
    }

    const requested = new Map();
    for (const returnItem of items) {
      const quantity = parseFloat(returnItem.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        return res.status(400).json({ success: false, message: 'Refund quantities must be greater than zero.' });
      }
      requested.set(returnItem.productId, (requested.get(returnItem.productId) || 0) + quantity);
    }

    // Calculate refund amount and prevent cumulative over-refunds.
    let refundTotal = 0;
    const saleItemMap = new Map();
    sale.items.forEach((item) => saleItemMap.set(item.productId, item));

    for (const [productId, qty] of requested) {
      const orig = saleItemMap.get(productId);
      if (!orig) {
        return res.status(400).json({
          success: false,
          message: `Product was not part of this sale.`,
        });
      }
      const alreadyRefunded = previouslyRefunded.get(productId) || 0;
      if (alreadyRefunded + qty > Number(orig.quantity) + 0.000001) {
        return res.status(400).json({
          success: false,
          message: `Invalid refund quantity for ${orig.productName}. Remaining refundable quantity: ${Math.max(0, Number(orig.quantity) - alreadyRefunded)}`,
        });
      }

      const itemRefundAmount = (Number(orig.lineTotal) / Number(orig.quantity)) * qty;
      refundTotal += itemRefundAmount;
    }

    refundTotal = Math.round((refundTotal + Number.EPSILON) * 100) / 100;
    if (previouslyRefundedTotal + refundTotal > Number(sale.totalAmount) + 0.01) {
      return res.status(400).json({ success: false, message: 'Refund amount exceeds the remaining refundable balance.' });
    }

    const normalizedItems = Array.from(requested, ([productId, quantity]) => ({ productId, quantity }));

    const refundNumber = generateRefundNumber();

    const refundRecord = await prisma.$transaction(async (tx) => {
      // 1. Restock items if selected
      if (restockItems) {
        for (const item of normalizedItems) {
          const quantity = item.quantity;
          const updated = await tx.product.update({
            where: { id: item.productId },
            data: { stockQuantity: { increment: quantity } },
          });

          await tx.inventoryMovement.create({
            data: {
              productId: item.productId,
              type: 'RETURN',
              quantity,
              balanceAfter: updated.stockQuantity,
              reason: `Refund ${refundNumber} for Sale ${sale.transactionNumber}`,
              userId: req.user.id,
              saleId: sale.id,
            },
          });
        }
      }

      // 2. Create Refund record
      const createdRefund = await tx.refund.create({
        data: {
          refundNumber,
          saleId: sale.id,
          userId: req.user.id,
          amount: refundTotal,
          reason,
          restockItems,
          itemsJson: normalizedItems,
        },
      });

      // 3. Mark sale status
      await tx.sale.update({
        where: { id: sale.id },
        data: {
          status: previouslyRefundedTotal + refundTotal >= Number(sale.totalAmount) - 0.01 ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
        },
      });

      return createdRefund;
    });

    await createAuditLog({
      userId: req.user.id,
      action: 'SALE_REFUNDED',
      entity: 'Refund',
      entityId: refundRecord.id,
      details: { saleTransactionNumber: sale.transactionNumber, refundTotal },
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: 'Refund processed successfully.',
      data: refundRecord,
    });
  } catch (error) {
    next(error);
  }
};
