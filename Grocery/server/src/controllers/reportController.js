const prisma = require('../config/db');

function getTimeZoneParts(date, timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date).reduce((parts, part) => {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
    return parts;
  }, {});
}

function getTimeZoneOffset(date, timeZone) {
  const parts = getTimeZoneParts(date, timeZone);
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - date.getTime();
}

function getTodayRange(timeZone) {
  const now = new Date();
  const parts = getTimeZoneParts(now, timeZone);
  const localMidnight = Date.UTC(parts.year, parts.month - 1, parts.day);
  const start = new Date(localMidnight - getTimeZoneOffset(new Date(localMidnight), timeZone));
  const nextLocalMidnight = localMidnight + 24 * 60 * 60 * 1000;
  const end = new Date(nextLocalMidnight - getTimeZoneOffset(new Date(nextLocalMidnight), timeZone) - 1);
  return { start, end };
}

function getDateKey(date, timeZone) {
  const parts = getTimeZoneParts(date, timeZone);
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

// Dashboard summary cards & quick stats
exports.getDashboardStats = async (req, res, next) => {
  try {
    const requestedTimeZone = req.query.timezone || 'UTC';
    let timeZone = requestedTimeZone;
    let todayStart;
    let todayEnd;
    try {
      ({ start: todayStart, end: todayEnd } = getTodayRange(timeZone));
    } catch {
      timeZone = 'UTC';
      ({ start: todayStart, end: todayEnd } = getTodayRange(timeZone));
    }

    // Use the same base scope as the Transactions page for the displayed
    // sales total: every non-deleted sale created today. Status-specific
    // metrics are calculated separately below.
    const todaySalesWhere = {
      deletedAt: null,
      createdAt: { gte: todayStart, lte: todayEnd },
    };
    const saleWhere = {
      ...todaySalesWhere,
      status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED'] },
    };
    // Keep dashboard totals in the database instead of loading every sale and
    // line item into the Node.js process.
    const [salesSummary, completedSalesSummary, itemSummary, profitSummary, refundSummary] = await Promise.all([
      prisma.sale.aggregate({ where: todaySalesWhere, _sum: { totalAmount: true } }),
      prisma.sale.aggregate({ where: saleWhere, _count: { _all: true } }),
      prisma.saleItem.aggregate({ where: { sale: saleWhere }, _sum: { quantity: true } }),
      prisma.$queryRaw`
        SELECT COALESCE(SUM(si."lineTotal" - (si."costPrice" * si."quantity")), 0) AS "profit"
        FROM "sale_items" si
        INNER JOIN "sales" s ON s."id" = si."saleId"
        WHERE s."createdAt" >= ${todayStart}
          AND s."createdAt" <= ${todayEnd}
          AND s."deletedAt" IS NULL
          AND s."status" IN ('COMPLETED', 'PARTIALLY_REFUNDED')
      `,
      // Only subtract refunds belonging to sales in today's window. A refund
      // created today can belong to an older sale and must not erase today's
      // sales total.
      prisma.refund.aggregate({ where: { sale: saleWhere }, _sum: { amount: true } }),
    ]);

    const grossTodaySalesTotal = Number(salesSummary._sum.totalAmount || 0);
    const todayItemsSold = Number(itemSummary._sum.quantity || 0);
    let todayEstimatedProfit = Number(profitSummary[0]?.profit || 0);
    const todayRefundedTotal = Number(refundSummary._sum.amount || 0);
    // The dashboard card is labelled "Total Sales (Today)" and should match
    // the transaction ledger's recorded sale totals. Refunds are reported
    // separately instead of making a completed sale appear as zero sales.
    const todaySalesTotal = grossTodaySalesTotal;
    const todayNetSalesTotal = Math.max(0, grossTodaySalesTotal - todayRefundedTotal);
    todayEstimatedProfit = Math.max(0, todayEstimatedProfit - todayRefundedTotal);

    const transactionCount = completedSalesSummary._count._all;
    const averageTransactionValue = transactionCount > 0 ? todaySalesTotal / transactionCount : 0;

    // Low stock items count
    const allProducts = await prisma.product.findMany({
      where: { isActive: true },
      select: { id: true, name: true, stockQuantity: true, minStockLevel: true, barcode: true, sku: true },
    });

    const lowStockAlerts = allProducts.filter((p) => p.stockQuantity <= p.minStockLevel);
    const customerCount = await prisma.customer.count();

    const trendStart = new Date(todayStart);
    trendStart.setDate(trendStart.getDate() - 6);
    const trendSales = await prisma.sale.findMany({
      where: {
        deletedAt: null,
        createdAt: { gte: trendStart, lte: todayEnd },
        status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED'] },
      },
      select: { totalAmount: true, createdAt: true },
    });
    const salesTrend = Array.from({ length: 7 }, (_, index) => {
      const day = new Date(trendStart);
      day.setDate(trendStart.getDate() + index);
      const key = getDateKey(day, timeZone);
      return trendSales
        .filter((sale) => getDateKey(new Date(sale.createdAt), timeZone) === key)
        .reduce((total, sale) => total + Number(sale.totalAmount || 0), 0);
    });

    // Recent 10 transactions
    const recentTransactions = await prisma.sale.findMany({
      where: { deletedAt: null },
      take: 10,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        transactionNumber: true,
        totalAmount: true,
        paymentMethod: true,
        status: true,
        createdAt: true,
        cashier: { select: { fullName: true, username: true } },
      },
    });

    res.json({
      success: true,
      data: {
        today: {
          salesTotal: todaySalesTotal,
          grossSalesTotal: grossTodaySalesTotal,
          netSalesTotal: todayNetSalesTotal,
          refundedTotal: todayRefundedTotal,
          transactionCount,
          itemsSold: todayItemsSold,
          averageTransactionValue,
          estimatedProfit: todayEstimatedProfit,
        },
        lowStockCount: lowStockAlerts.length,
        lowStockItems: lowStockAlerts.slice(0, 10),
        customerCount,
        salesTrend,
        recentTransactions,
      },
    });
  } catch (error) {
    next(error);
  }
};

// Comprehensive reports (daily, weekly, monthly, by payment, best sellers)
exports.getReports = async (req, res, next) => {
  try {
    const { period = 'daily', startDate, endDate } = req.query;

    let start = new Date();
    let end = new Date();
    end.setHours(23, 59, 59, 999);

    if (startDate || endDate) {
      if (!startDate || !endDate) {
        return res.status(400).json({ success: false, message: 'Both startDate and endDate are required.' });
      }
      start = new Date(startDate);
      start.setHours(0, 0, 0, 0);
      end = new Date(endDate);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        return res.status(400).json({ success: false, message: 'Invalid report date range.' });
      }
      if (start > end) {
        return res.status(400).json({ success: false, message: 'Report start date cannot be after end date.' });
      }
      end.setHours(23, 59, 59, 999);
    } else {
      if (period === 'daily') {
        start.setHours(0, 0, 0, 0);
      } else if (period === 'weekly') {
        start.setDate(start.getDate() - 7);
        start.setHours(0, 0, 0, 0);
      } else if (period === 'monthly') {
        start.setDate(start.getDate() - 30);
        start.setHours(0, 0, 0, 0);
      }
    }

    const sales = await prisma.sale.findMany({
      where: {
        deletedAt: null,
        createdAt: { gte: start, lte: end },
        status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED'] },
      },
      select: {
        totalAmount: true,
        itemDiscountTotal: true,
        orderDiscountTotal: true,
        taxTotal: true,
        createdAt: true,
        cashier: { select: { id: true, fullName: true, username: true } },
        paymentMethod: true,
        items: {
          select: {
            productId: true,
            productName: true,
            sku: true,
            quantity: true,
            lineTotal: true,
            costPrice: true,
          },
        },
      },
    });

    let totalRevenue = 0;
    let totalDiscount = 0;
    let totalTax = 0;
    let totalItems = 0;
    const paymentBreakdown = {
      CASH: 0,
      GCASH: 0,
      QRPH: 0,
      MAYA: 0,
      CARD: 0,
      OTHER: 0,
    };

    const productSalesMap = new Map();
    const cashierSalesMap = new Map();
    const peakHoursMap = new Map();
    const dailySalesMap = new Map();
    let estimatedGrossProfit = 0;

    sales.forEach((s) => {
      const saleDate = new Date(s.createdAt).toISOString().slice(0, 10);
      totalRevenue += Number(s.totalAmount);
      totalDiscount += Number(s.itemDiscountTotal) + Number(s.orderDiscountTotal);
      totalTax += Number(s.taxTotal);

      // Payment breakdown
      const method = s.paymentMethod || 'CASH';
      paymentBreakdown[method] = (paymentBreakdown[method] || 0) + Number(s.totalAmount);

      const cashierId = s.cashier?.id || 'unknown';
      const cashier = cashierSalesMap.get(cashierId) || {
        cashierId,
        cashierName: s.cashier?.fullName || s.cashier?.username || 'Unknown cashier',
        transactions: 0,
        sales: 0,
        itemsSold: 0,
      };
      cashier.transactions += 1;
      cashier.sales += Number(s.totalAmount);

      const hour = new Date(s.createdAt).getHours();
      const hourBucket = peakHoursMap.get(hour) || { hour, transactions: 0, sales: 0 };
      hourBucket.transactions += 1;
      hourBucket.sales += Number(s.totalAmount);
      peakHoursMap.set(hour, hourBucket);

      // Products breakdown
      s.items.forEach((item) => {
        totalItems += Number(item.quantity);
        cashier.itemsSold += Number(item.quantity);
        estimatedGrossProfit += Number(item.lineTotal) - (Number(item.costPrice) * Number(item.quantity));
        const current = productSalesMap.get(item.productId) || {
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          quantity: 0,
          revenue: 0,
        };
          current.quantity += Number(item.quantity);
        current.revenue += Number(item.lineTotal);
        productSalesMap.set(item.productId, current);
      });
      estimatedGrossProfit -= Number(s.orderDiscountTotal || 0);
      cashierSalesMap.set(cashierId, cashier);

      const daily = dailySalesMap.get(saleDate) || { date: saleDate, totalSales: 0, profit: 0 };
      daily.totalSales += Number(s.totalAmount);
      daily.profit += s.items.reduce(
        (profit, item) => profit + Number(item.lineTotal) - (Number(item.costPrice) * Number(item.quantity)),
        0,
      ) - Number(s.orderDiscountTotal || 0);
      dailySalesMap.set(saleDate, daily);
    });

    const bestSellers = Array.from(productSalesMap.values())
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 15);

    // Refunds in the period
    const refunds = await prisma.refund.findMany({
      where: { createdAt: { gte: start, lte: end }, sale: { deletedAt: null } },
    });
    const totalRefunded = refunds.reduce((sum, r) => sum + Number(r.amount), 0);
    refunds.forEach((refund) => {
      const refundDate = new Date(refund.createdAt).toISOString().slice(0, 10);
      const daily = dailySalesMap.get(refundDate) || { date: refundDate, totalSales: 0, profit: 0 };
      daily.totalSales -= Number(refund.amount);
      daily.profit -= Number(refund.amount);
      dailySalesMap.set(refundDate, daily);
    });
    const cashierPerformance = Array.from(cashierSalesMap.values())
      .map((cashier) => ({
        ...cashier,
        averageSale: cashier.transactions ? cashier.sales / cashier.transactions : 0,
      }))
      .sort((a, b) => b.sales - a.sales);
    const peakHours = Array.from(peakHoursMap.values())
      .sort((a, b) => b.transactions - a.transactions || b.sales - a.sales)
      .slice(0, 8);
    const estimatedProfit = Math.max(0, estimatedGrossProfit - totalRefunded);

    res.json({
      success: true,
      data: {
        period,
        startDate: start,
        endDate: end,
        summary: {
          totalSales: totalRevenue,
          netSales: totalRevenue - totalRefunded,
          transactionCount: sales.length,
          totalItemsSold: totalItems,
          totalDiscount,
          totalTax,
          totalRefunded,
          refundCount: refunds.length,
          estimatedProfit,
        },
        paymentBreakdown,
        dailySales: Array.from(dailySalesMap.values())
          .map((day) => ({ ...day, totalSales: Math.max(0, day.totalSales), profit: Math.max(0, day.profit) }))
          .sort((a, b) => a.date.localeCompare(b.date)),
        bestSellers,
        cashierPerformance,
        peakHours,
      },
    });
  } catch (error) {
    next(error);
  }
};
