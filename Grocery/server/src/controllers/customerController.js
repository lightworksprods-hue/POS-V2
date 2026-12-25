const prisma = require('../config/db');
const { createCustomerBarcode } = require('../utils/barcode');

function normalizePhone(phone) {
  return String(phone || '').trim().replace(/[\s()-]/g, '');
}

exports.create = async (req, res, next) => {
  try {
    if (req.user.role !== 'SUPERADMIN') {
      const settings = await prisma.storeSettings.findFirst({ select: { maxCustomers: true } });
      const maxCustomers = Number(settings?.maxCustomers || 0);
      if (maxCustomers > 0 && await prisma.customer.count() >= maxCustomers) {
        return res.status(409).json({ success: false, code: 'CUSTOMER_LIMIT_REACHED', message: `The customer limit is ${maxCustomers}. Ask the superadmin to increase it.` });
      }
    }

    const phone = normalizePhone(req.body.phone);
    const fullName = String(req.body.fullName || '').trim();
    if (!phone || phone.replace(/\D/g, '').length < 7) {
      return res.status(400).json({ success: false, message: 'A valid phone number with at least 7 digits is required.' });
    }
    if (fullName.length > 100) {
      return res.status(400).json({ success: false, message: 'Customer name must be 100 characters or fewer.' });
    }
    for (let attempt = 0; attempt < 10; attempt += 1) {
      try {
        const customer = await prisma.customer.create({
          data: { phone, barcode: createCustomerBarcode(), fullName: fullName || null },
          select: { id: true, phone: true, barcode: true, fullName: true, pointsBalance: true, totalSpent: true, createdAt: true, updatedAt: true },
        });
        return res.status(201).json({ success: true, data: customer });
      } catch (error) {
        if (error.code !== 'P2002' || error.meta?.target?.includes('phone')) throw error;
      }
    }
    return res.status(503).json({ success: false, message: 'Unable to generate a unique customer barcode. Please try again.' });
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ success: false, message: 'A customer with this phone number already exists.' });
    next(error);
  }
};

function rewardSelect() {
  return {
    id: true,
    productId: true,
    name: true,
    description: true,
    imageUrl: true,
    stockQuantity: true,
    pointsCost: true,
    isActive: true,
    product: { select: { id: true, name: true, sku: true, sellingPrice: true, stockQuantity: true, isActive: true } },
  };
}

const availableRewardWhere = {
  isActive: true,
  OR: [{ product: null }, { product: { isActive: true } }],
};

exports.lookup = async (req, res, next) => {
  try {
    const phone = normalizePhone(req.query.phone);
    if (!phone) return res.status(400).json({ success: false, message: 'Phone number is required.' });
    const customer = await prisma.customer.findUnique({ where: { phone } });
    const rewards = await prisma.loyaltyReward.findMany({
      where: availableRewardWhere,
      select: rewardSelect(),
      orderBy: { pointsCost: 'asc' },
    });
    res.json({ success: true, data: customer || null, rewards });
  } catch (error) {
    next(error);
  }
};

exports.lookupBarcode = async (req, res, next) => {
  try {
    const barcode = String(req.params.barcode || '').trim();
    if (!barcode) return res.status(400).json({ success: false, message: 'Customer barcode is required.' });
    const customer = await prisma.customer.findUnique({ where: { barcode } });
    if (!customer) return res.status(404).json({ success: false, message: 'Customer barcode was not found.' });
    const rewards = await prisma.loyaltyReward.findMany({
      where: availableRewardWhere,
      select: rewardSelect(),
      orderBy: { pointsCost: 'asc' },
    });
    res.json({ success: true, data: customer, rewards });
  } catch (error) {
    next(error);
  }
};

// Public, limited lookup used by the customer-facing points tracker.
// Do not return the customer's name, phone, or transaction history here.
exports.pointsLookup = async (req, res, next) => {
  try {
    const phone = normalizePhone(req.query.phone);
    if (!phone) return res.status(400).json({ success: false, message: 'Phone number is required.' });

    const customer = await prisma.customer.findUnique({
      where: { phone },
      select: { pointsBalance: true, updatedAt: true },
    });

    const rewards = await prisma.loyaltyReward.findMany({
      where: availableRewardWhere,
      select: rewardSelect(),
      orderBy: { pointsCost: 'asc' },
    });

    res.json({
      success: true,
      data: customer ? { pointsBalance: customer.pointsBalance, updatedAt: customer.updatedAt } : null,
      rewards,
    });
  } catch (error) {
    next(error);
  }
};

exports.listRewards = async (req, res, next) => {
  try {
    const rewards = await prisma.loyaltyReward.findMany({
      select: rewardSelect(),
      orderBy: [{ isActive: 'desc' }, { pointsCost: 'asc' }, { createdAt: 'desc' }],
    });
    res.json({ success: true, data: rewards });
  } catch (error) {
    next(error);
  }
};

exports.createReward = async (req, res, next) => {
  try {
    if (req.user.role !== 'SUPERADMIN') {
      const settings = await prisma.storeSettings.findFirst({ select: { maxLoyaltyRewards: true } });
      const maxLoyaltyRewards = Number(settings?.maxLoyaltyRewards || 0);
      if (maxLoyaltyRewards > 0 && await prisma.loyaltyReward.count() >= maxLoyaltyRewards) {
        return res.status(409).json({ success: false, code: 'LOYALTY_LIMIT_REACHED', message: `The loyalty reward limit is ${maxLoyaltyRewards}. Ask the superadmin to increase it.` });
      }
    }

    const productId = String(req.body.productId || '').trim() || null;
    const name = String(req.body.name || '').trim().slice(0, 120);
    const description = String(req.body.description || '').trim().slice(0, 500) || null;
    const imageUrl = String(req.body.imageUrl || '').trim() || null;
    const stockQuantity = Math.max(0, Math.floor(Number(req.body.stockQuantity || 0)));
    const pointsCost = Math.floor(Number(req.body.pointsCost));
    if (!name || !Number.isFinite(pointsCost) || pointsCost < 1) {
      return res.status(400).json({ success: false, message: 'A reward name and a points cost of at least 1 are required.' });
    }
    const reward = await prisma.loyaltyReward.create({
      data: { productId, name, description, imageUrl, stockQuantity, pointsCost, isActive: req.body.isActive !== false },
      select: rewardSelect(),
    });
    res.status(201).json({ success: true, data: reward });
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ success: false, message: 'This product already has a loyalty reward.' });
    next(error);
  }
};

exports.updateReward = async (req, res, next) => {
  try {
    const id = String(req.params.id || '').trim();
    const data = {};
    if (req.body.name !== undefined) data.name = String(req.body.name || '').trim().slice(0, 120);
    if (req.body.description !== undefined) data.description = String(req.body.description || '').trim().slice(0, 500) || null;
    if (req.body.imageUrl !== undefined) data.imageUrl = String(req.body.imageUrl || '').trim() || null;
    if (req.body.stockQuantity !== undefined) {
      const stockQuantity = Math.floor(Number(req.body.stockQuantity));
      if (!Number.isFinite(stockQuantity) || stockQuantity < 0) return res.status(400).json({ success: false, message: 'Stock must be zero or greater.' });
      data.stockQuantity = stockQuantity;
    }
    if (req.body.pointsCost !== undefined) {
      const pointsCost = Math.floor(Number(req.body.pointsCost));
      if (!Number.isFinite(pointsCost) || pointsCost < 1) return res.status(400).json({ success: false, message: 'Points cost must be at least 1.' });
      data.pointsCost = pointsCost;
    }
    if (req.body.isActive !== undefined) data.isActive = Boolean(req.body.isActive);
    const reward = await prisma.loyaltyReward.update({ where: { id }, data, select: rewardSelect() });
    res.json({ success: true, data: reward });
  } catch (error) {
    next(error);
  }
};

exports.deleteReward = async (req, res, next) => {
  try {
    await prisma.loyaltyReward.delete({ where: { id: String(req.params.id || '').trim() } });
    res.json({ success: true, message: 'Reward removed.' });
  } catch (error) {
    if (error.code === 'P2003') return res.status(409).json({ success: false, message: 'This reward has redemption history. Disable it instead.' });
    next(error);
  }
};

exports.redeem = async (req, res, next) => {
  try {
    const phone = normalizePhone(req.body.phone);
    const rewardId = String(req.body.rewardId || '').trim();
    if (!phone || !rewardId) return res.status(400).json({ success: false, message: 'Customer phone and reward are required.' });

    const customer = await prisma.customer.findUnique({ where: { phone }, select: { pointsBalance: true } });
    const reward = await prisma.loyaltyReward.findUnique({ where: { id: rewardId }, include: { product: true } });
    if (!customer) return res.status(404).json({ success: false, message: 'Customer was not found.' });
    if (!reward?.isActive || !reward.product.isActive) return res.status(400).json({ success: false, message: 'This reward is no longer available.' });
    if (Number(reward.product.stockQuantity) < 1) return res.status(409).json({ success: false, message: 'This reward is out of stock.' });
    if (customer.pointsBalance < reward.pointsCost) return res.status(400).json({ success: false, message: 'Customer does not have enough points.' });

    // This only validates and prepares the reward. Points and inventory are
    // deducted atomically when the checkout containing this reward completes.
    res.json({
      success: true,
      data: {
        rewardId: reward.id,
        pointsSpent: reward.pointsCost,
        product: reward.product,
      },
      message: 'Reward added to the pending cart.',
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ success: false, message: error.message });
    next(error);
  }
};

exports.list = async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim();
    const customers = await prisma.customer.findMany({
      where: search ? { OR: [{ phone: { contains: search } }, { barcode: { contains: search } }, { fullName: { contains: search, mode: 'insensitive' } }] } : undefined,
      orderBy: [{ pointsBalance: 'desc' }, { updatedAt: 'desc' }],
      take: 200,
      select: {
        id: true,
        phone: true,
        barcode: true,
        fullName: true,
        pointsBalance: true,
        totalSpent: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { sales: true, loyaltyTransactions: true } },
      },
    });
    res.json({ success: true, data: customers });
  } catch (error) {
    next(error);
  }
};
