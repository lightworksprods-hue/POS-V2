const prisma = require('../config/db');
const bcrypt = require('bcryptjs');

// Get current store settings
exports.getSettings = async (req, res, next) => {
  try {
    let settings = await prisma.storeSettings.findFirst();
    if (!settings) {
      settings = await prisma.storeSettings.create({
        data: {
          storeName: 'JAT MARKETING',
          storeAddress: '123 Market Avenue, Metro Manila',
          phone: '+63 912 345 6789',
          taxRate: 0.00,
          currencySymbol: '₱',
          receiptFooter: 'Thank you for shopping at JAT MARKETING! Please come again.',
          receiptPaperWidth: '80mm',
          loyaltyPointsPerHundred: 1.00,
          systemActive: true,
          maxProducts: 0,
          maxCustomers: 0,
          maxLoyaltyRewards: 0,
          posCreationDate: new Date('2026-05-31T00:00:00.000Z'),
        },
      });
    } else if (settings.storeName === 'Metro Pink Supermart' || settings.storeName === 'MONA') {
      // Migrate databases created with the original demo store names.
      settings = await prisma.storeSettings.update({
        where: { id: settings.id },
        data: {
          storeName: 'JAT MARKETING',
          receiptFooter: 'Thank you for shopping at JAT MARKETING! Please come again.',
        },
      });
    }
    const { refundManagerPinHash, ...safeSettings } = settings;
    res.json({ success: true, data: { ...safeSettings, refundManagerPinSet: Boolean(refundManagerPinHash) } });
  } catch (error) {
    next(error);
  }
};

// Superadmin-only catalog and loyalty limits. Zero means unlimited.
exports.updateLimits = async (req, res, next) => {
  try {
    const parseLimit = (value, label) => {
      const limit = Number(value);
      if (!Number.isInteger(limit) || limit < 0) {
        throw { status: 400, message: `${label} must be a whole number of 0 or more.` };
      }
      return limit;
    };

    const data = {
      maxProducts: parseLimit(req.body.maxProducts, 'Product limit'),
      maxCustomers: parseLimit(req.body.maxCustomers, 'Customer limit'),
      maxLoyaltyRewards: parseLimit(req.body.maxLoyaltyRewards, 'Loyalty reward limit'),
    };
    let settings = await prisma.storeSettings.findFirst();
    settings = settings
      ? await prisma.storeSettings.update({ where: { id: settings.id }, data })
      : await prisma.storeSettings.create({ data });

    res.json({ success: true, message: 'System limits saved.', data: settings });
  } catch (error) {
    next(error);
  }
};

exports.updateSystemStatus = async (req, res, next) => {
  try {
    const systemActive = Boolean(req.body.systemActive);
    let settings = await prisma.storeSettings.findFirst();
    settings = settings
      ? await prisma.storeSettings.update({ where: { id: settings.id }, data: { systemActive } })
      : await prisma.storeSettings.create({ data: { systemActive } });

    res.json({ success: true, message: systemActive ? 'POS system activated.' : 'POS system deactivated.', data: settings });
  } catch (error) {
    next(error);
  }
};

// Update store settings (Admin only)
exports.updateSettings = async (req, res, next) => {
  try {
    const { storeName, storeAddress, phone, taxRate, currencySymbol, receiptFooter, receiptPaperWidth, loyaltyPointsPerHundred, refundManagerPin, currentRefundManagerPin } = req.body;

    let settings = await prisma.storeSettings.findFirst();
    const data = {};
    if (storeName !== undefined) data.storeName = storeName.trim();
    if (storeAddress !== undefined) data.storeAddress = storeAddress.trim();
    if (phone !== undefined) data.phone = phone.trim();
    if (taxRate !== undefined) data.taxRate = parseFloat(taxRate) || 0;
    if (currencySymbol !== undefined) data.currencySymbol = currencySymbol.trim();
    if (receiptFooter !== undefined) data.receiptFooter = receiptFooter.trim();
    if (receiptPaperWidth !== undefined && ['58mm', '80mm', 'A4'].includes(receiptPaperWidth)) data.receiptPaperWidth = receiptPaperWidth;
    if (loyaltyPointsPerHundred !== undefined) data.loyaltyPointsPerHundred = Math.max(0, parseFloat(loyaltyPointsPerHundred) || 0);
    const newRefundManagerPin = String(refundManagerPin || '').trim();
    if (newRefundManagerPin) {
      if (!/^\d{6}$/.test(newRefundManagerPin)) {
        return res.status(400).json({ success: false, message: 'Refund approval PIN must contain exactly 6 digits.' });
      }
      if (settings?.refundManagerPinHash) {
        const currentPin = String(currentRefundManagerPin || '').trim();
        if (!/^\d{6}$/.test(currentPin)) {
          return res.status(400).json({ success: false, message: 'Enter the current 6-digit Store Manager PIN before changing it.' });
        }
        if (!(await bcrypt.compare(currentPin, settings.refundManagerPinHash))) {
          return res.status(403).json({ success: false, message: 'The current Store Manager PIN is incorrect.' });
        }
      }
      data.refundManagerPinHash = await bcrypt.hash(newRefundManagerPin, 10);
    }

    if (settings) {
      settings = await prisma.storeSettings.update({
        where: { id: settings.id },
        data,
      });
    } else {
      settings = await prisma.storeSettings.create({ data });
    }

    const { refundManagerPinHash, ...safeSettings } = settings;
    res.json({
      success: true,
      message: 'Store settings saved successfully.',
      data: { ...safeSettings, refundManagerPinSet: Boolean(refundManagerPinHash) },
    });
  } catch (error) {
    next(error);
  }
};
