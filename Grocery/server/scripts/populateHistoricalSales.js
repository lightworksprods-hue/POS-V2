/*
 * Populate the missing historical sales period from June 1 through October 25,
 * 2026. November is used as the source pattern; no existing rows are updated.
 *
 * Run with:
 *   node scripts/populateHistoricalSales.js
 */
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const { randomUUID } = require('crypto');

const prisma = new PrismaClient();
const SOURCE_START = new Date('2026-11-01T00:00:00.000Z');
const SOURCE_END = new Date('2026-12-01T00:00:00.000Z');
const TARGET_START = new Date('2026-06-01T00:00:00.000Z');
const TARGET_END = new Date('2026-10-26T00:00:00.000Z');

function toMoney(value) {
  return Number(value);
}

function targetDates() {
  const dates = [];
  for (let date = new Date(TARGET_START); date < TARGET_END; date.setUTCDate(date.getUTCDate() + 1)) {
    dates.push(new Date(date));
  }
  return dates;
}

function sourceTimestamp(sourceDate, targetDate) {
  return new Date(Date.UTC(
    targetDate.getUTCFullYear(),
    targetDate.getUTCMonth(),
    targetDate.getUTCDate(),
    sourceDate.getUTCHours(),
    sourceDate.getUTCMinutes(),
    sourceDate.getUTCSeconds(),
    sourceDate.getUTCMilliseconds(),
  ));
}

function transactionNumber(date, sequence) {
  const ymd = date.toISOString().slice(0, 10).replaceAll('-', '');
  return `POS-${ymd}-${String(sequence + 1).padStart(4, '0')}`;
}

async function main() {
  const existing = await prisma.sale.count({
    where: { notes: { startsWith: 'Historical sample' } },
  });
  if (existing > 0) {
    throw new Error(`Historical seed already exists (${existing} historical transactions); refusing to duplicate it.`);
  }

  const sourceSales = await prisma.sale.findMany({
    where: {
      createdAt: { gte: SOURCE_START, lt: SOURCE_END },
      deletedAt: null,
    },
    orderBy: { createdAt: 'asc' },
    include: { items: true, payments: true },
  });
  if (sourceSales.length === 0) {
    throw new Error('No November source sales were found.');
  }
  const sourceRefunds = await prisma.refund.findMany({
    where: { saleId: { in: sourceSales.map((sale) => sale.id) } },
  });
  const refundsBySale = new Map();
  for (const refund of sourceRefunds) {
    if (!refundsBySale.has(refund.saleId)) refundsBySale.set(refund.saleId, []);
    refundsBySale.get(refund.saleId).push(refund);
  }

  const sourceByDay = new Map();
  for (const sale of sourceSales) {
    const day = sale.createdAt.getUTCDate();
    if (!sourceByDay.has(day)) sourceByDay.set(day, []);
    sourceByDay.get(day).push(sale);
  }

  const dates = targetDates();
  let createdSales = 0;
  let createdItems = 0;
  let createdPayments = 0;
  const saleRows = [];
  const itemRows = [];
  const paymentRows = [];
  const refundRows = [];

  for (const date of dates) {
    // November has 30 days, so day 31 is never needed by this target range.
    const sourceDay = ((date.getUTCDate() - 1) % 30) + 1;
    const sourceDaySales = sourceByDay.get(sourceDay) || [];

    for (let index = 0; index < sourceDaySales.length; index += 1) {
      const source = sourceDaySales[index];
      const createdAt = sourceTimestamp(source.createdAt, date);
      const saleId = randomUUID();
      saleRows.push({
          id: saleId,
          transactionNumber: transactionNumber(date, index),
          cashierId: source.cashierId,
          customerId: source.customerId,
          subtotal: toMoney(source.subtotal),
          itemDiscountTotal: toMoney(source.itemDiscountTotal),
          orderDiscountTotal: toMoney(source.orderDiscountTotal),
          taxTotal: toMoney(source.taxTotal),
          totalAmount: toMoney(source.totalAmount),
          amountTendered: toMoney(source.amountTendered),
          changeDue: toMoney(source.changeDue),
          paymentMethod: source.paymentMethod,
          paymentReference: source.paymentReference,
          status: source.status,
          notes: source.notes ? `Historical sample: ${source.notes}` : 'Historical sample data',
          createdAt,
          updatedAt: createdAt,
        });
      for (const item of source.items) {
        itemRows.push({
              id: randomUUID(),
              saleId,
              productId: item.productId,
              productName: item.productName,
              sku: item.sku,
              barcode: item.barcode,
              unitPrice: toMoney(item.unitPrice),
              costPrice: toMoney(item.costPrice),
              quantity: toMoney(item.quantity),
              freeQuantity: toMoney(item.freeQuantity),
              stockQuantity: toMoney(item.stockQuantity),
              discount: toMoney(item.discount),
              lineTotal: toMoney(item.lineTotal),
              createdAt,
            });
      }
      for (const payment of source.payments) {
        paymentRows.push({
              id: randomUUID(),
              saleId,
              amount: toMoney(payment.amount),
              method: payment.method,
              referenceNo: payment.referenceNo,
              createdAt,
            });
      }

      createdSales += 1;
      createdItems += source.items.length;
      createdPayments += source.payments.length;

      // Preserve refund/report behavior for the source sale when applicable.
      for (const refund of refundsBySale.get(source.id) || []) {
        refundRows.push({
            id: randomUUID(),
            refundNumber: `HIST-${date.toISOString().slice(0, 10).replaceAll('-', '')}-${refund.refundNumber}`,
            saleId,
            userId: refund.userId,
            amount: toMoney(refund.amount),
            reason: refund.reason,
            restockItems: refund.restockItems,
            itemsJson: refund.itemsJson,
            createdAt: sourceTimestamp(refund.createdAt, date),
          });
      }
    }
  }

  const insertBatches = async (model, rows) => {
    for (let index = 0; index < rows.length; index += 500) {
      await model.createMany({ data: rows.slice(index, index + 500) });
    }
  };
  // Parent rows first, then their dependent rows to satisfy foreign keys.
  await insertBatches(prisma.sale, saleRows);
  await insertBatches(prisma.saleItem, itemRows);
  await insertBatches(prisma.payment, paymentRows);
  await insertBatches(prisma.refund, refundRows);

  console.log(JSON.stringify({ createdSales: saleRows.length, createdItems: itemRows.length, createdPayments: paymentRows.length, createdRefunds: refundRows.length }, null, 2));
}

main()
  .catch((error) => {
    console.error('Historical sales population failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
