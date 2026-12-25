/* Make the generated HIST sales vary by month, day, and week.
 * Existing October 26–31 and November records are not touched.
 */
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  // Keep a different proportion of generated transactions in each month.
  // This changes transaction counts while preserving the source data's normal
  // product mix and the existing last week of October records.
  const deletedRefunds = await prisma.$executeRaw`
    WITH candidates AS (
      SELECT id
      FROM "sales"
      WHERE "transactionNumber" LIKE 'HIST-%'
        AND "createdAt" >= TIMESTAMP '2026-06-01'
        AND "createdAt" < TIMESTAMP '2026-10-26'
        AND (ABS(hashtext("transactionNumber")::bigint) % 100) >= CASE EXTRACT(MONTH FROM "createdAt")::int
          WHEN 6 THEN 84
          WHEN 7 THEN 92
          WHEN 8 THEN 76
          WHEN 9 THEN 88
          WHEN 10 THEN 70
          ELSE 100
        END
    )
    DELETE FROM "refunds" WHERE "saleId" IN (SELECT id FROM candidates)
  `;

  const deletedSales = await prisma.$executeRaw`
    DELETE FROM "sales"
    WHERE "transactionNumber" LIKE 'HIST-%'
      AND "createdAt" >= TIMESTAMP '2026-06-01'
      AND "createdAt" < TIMESTAMP '2026-10-26'
      AND (ABS(hashtext("transactionNumber")::bigint) % 100) >= CASE EXTRACT(MONTH FROM "createdAt")::int
        WHEN 6 THEN 84
        WHEN 7 THEN 92
        WHEN 8 THEN 76
        WHEN 9 THEN 88
        WHEN 10 THEN 70
        ELSE 100
      END
  `;

  // Apply a deterministic but changing factor. It varies with the date and
  // transaction number, so daily and weekly totals are not identical either.
  await prisma.$executeRaw`
    WITH factors AS (
      SELECT "id",
        0.76 + ((ABS(hashtext("transactionNumber")::bigint) + EXTRACT(DOY FROM "createdAt")::int * 7) % 49) / 100.0 AS factor
      FROM "sales"
      WHERE "transactionNumber" LIKE 'HIST-%'
    )
    UPDATE "sales" s
    SET "subtotal" = ROUND((s."subtotal" * f.factor)::numeric, 2),
        "itemDiscountTotal" = ROUND((s."itemDiscountTotal" * f.factor)::numeric, 2),
        "orderDiscountTotal" = ROUND((s."orderDiscountTotal" * f.factor)::numeric, 2),
        "taxTotal" = ROUND((s."taxTotal" * f.factor)::numeric, 2),
        "totalAmount" = ROUND((s."totalAmount" * f.factor)::numeric, 2),
        "amountTendered" = ROUND((s."amountTendered" * f.factor)::numeric, 2),
        "changeDue" = ROUND(GREATEST((s."amountTendered" * f.factor) - (s."totalAmount" * f.factor), 0)::numeric, 2),
        "updatedAt" = NOW()
    FROM factors f
    WHERE s."id" = f."id"
  `;

  await prisma.$executeRaw`
    WITH factors AS (
      SELECT s."id",
        0.76 + ((ABS(hashtext(s."transactionNumber")::bigint) + EXTRACT(DOY FROM s."createdAt")::int * 7) % 49) / 100.0 AS factor
      FROM "sales" s
      WHERE s."transactionNumber" LIKE 'HIST-%'
    )
    UPDATE "sale_items" i
    SET "unitPrice" = ROUND((i."unitPrice" * f.factor)::numeric, 2),
        "lineTotal" = ROUND((i."lineTotal" * f.factor)::numeric, 2)
    FROM factors f
    WHERE i."saleId" = f."id"
  `;

  await prisma.$executeRaw`
    WITH factors AS (
      SELECT s."id",
        0.76 + ((ABS(hashtext(s."transactionNumber")::bigint) + EXTRACT(DOY FROM s."createdAt")::int * 7) % 49) / 100.0 AS factor
      FROM "sales" s
      WHERE s."transactionNumber" LIKE 'HIST-%'
    )
    UPDATE "payments" p
    SET "amount" = ROUND((p."amount" * f.factor)::numeric, 2)
    FROM factors f
    WHERE p."saleId" = f."id"
  `;

  console.log(JSON.stringify({ deletedSales, deletedRefunds, message: 'Historical sales now vary by month, day, and week.' }, null, 2));
}

main()
  .catch((error) => {
    console.error('Historical variation failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
