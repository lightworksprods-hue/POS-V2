const prisma = require('../config/db');

function parseAmount(value) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? Math.round((amount + Number.EPSILON) * 100) / 100 : null;
}

function parseDueDate(value) {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

exports.list = async (req, res, next) => {
  try {
    const records = await prisma.creditRecord.findMany({ orderBy: { createdAt: 'desc' }, include: { payments: { orderBy: { createdAt: 'desc' } } } });
    res.json({ success: true, data: records });
  } catch (error) { next(error); }
};

exports.create = async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const amount = parseAmount(req.body.amount);
    const dueDate = parseDueDate(req.body.dueDate);
    if (!name || !amount || dueDate === undefined) return res.status(400).json({ success: false, message: 'Name, valid amount, and valid due date are required.' });
    const record = await prisma.creditRecord.create({ data: { name, phone: String(req.body.phone || '').trim() || null, amount, dueDate, note: String(req.body.note || '').trim() || null } });
    res.status(201).json({ success: true, data: record });
  } catch (error) { next(error); }
};

exports.pay = async (req, res, next) => {
  try {
    const payment = parseAmount(req.body.amount);
    if (!payment) return res.status(400).json({ success: false, message: 'Payment amount must be greater than zero.' });
    const record = await prisma.creditRecord.findUnique({ where: { id: req.params.id } });
    if (!record || record.status === 'PAID') return res.status(404).json({ success: false, message: 'Open credit record not found.' });
    const balance = Number(record.amount);
    if (payment > balance) return res.status(400).json({ success: false, message: 'Payment cannot exceed the remaining balance.' });
    const remaining = Math.round((balance - payment + Number.EPSILON) * 100) / 100;
    const updated = await prisma.$transaction(async (tx) => {
      await tx.creditPayment.create({ data: { creditId: record.id, amount: payment } });
      return tx.creditRecord.update({ where: { id: record.id }, data: { amount: remaining, status: remaining === 0 ? 'PAID' : 'OPEN', paidAt: remaining === 0 ? new Date() : null } });
    });
    res.json({ success: true, data: updated });
  } catch (error) { next(error); }
};

exports.markPaid = async (req, res, next) => {
  try {
    const record = await prisma.creditRecord.findUnique({ where: { id: req.params.id } });
    if (!record || record.status === 'PAID') return res.status(404).json({ success: false, message: 'Open credit record not found.' });
    const updated = await prisma.$transaction(async (tx) => {
      await tx.creditPayment.create({ data: { creditId: record.id, amount: record.amount } });
      return tx.creditRecord.update({ where: { id: record.id }, data: { amount: 0, status: 'PAID', paidAt: new Date() } });
    });
    res.json({ success: true, data: updated });
  } catch (error) { next(error); }
};
