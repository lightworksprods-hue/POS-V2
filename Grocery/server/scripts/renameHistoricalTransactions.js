/* Rename existing generated historical sale numbers from HIST to POS. */
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const historicalSales = await prisma.sale.findMany({
    where: {
      transactionNumber: { startsWith: 'HIST-' },
      notes: { startsWith: 'Historical sample' },
    },
    select: { id: true, transactionNumber: true },
    orderBy: { transactionNumber: 'asc' },
  });

  if (historicalSales.length === 0) {
    console.log('No generated HIST transactions found.');
    return;
  }

  const historicalIds = historicalSales.map((sale) => sale.id);

  await prisma.$transaction(async (tx) => {
    // Set-based updates avoid a long row-by-row transaction through the
    // Supabase pooler. Temporary values prevent unique-key collisions.
    await tx.$executeRawUnsafe(
      `UPDATE "sales"
       SET "transactionNumber" = 'MIGRATING-' || substring("transactionNumber" from 6)
       WHERE "id" = ANY($1::text[])`,
      historicalIds,
    );
    await tx.$executeRawUnsafe(
      `UPDATE "sales"
       SET "transactionNumber" = 'POS-' || substring("transactionNumber" from 11)
       WHERE "id" = ANY($1::text[])`,
      historicalIds,
    );
  }, { maxWait: 10000, timeout: 120000 });

  console.log(`Renamed ${historicalSales.length} historical transactions to POS numbers.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
