ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "barcode" TEXT;

WITH numbered AS (
  SELECT "id", LPAD(ROW_NUMBER() OVER (ORDER BY "createdAt", "id")::TEXT, 9, '0') AS sequence
  FROM "customers"
  WHERE "barcode" IS NULL
), bases AS (
  SELECT "id", '201' || sequence AS base
  FROM numbered
), values_with_check_digit AS (
  SELECT "id", base || ((10 - (SUM(SUBSTRING(base FROM digit_position FOR 1)::INTEGER * CASE WHEN digit_position % 2 = 1 THEN 1 ELSE 3 END) % 10)) % 10)::TEXT AS barcode
  FROM bases, generate_series(1, 12) AS digit_position
  GROUP BY "id", base
)
UPDATE "customers" AS customer
SET "barcode" = values_with_check_digit.barcode
FROM values_with_check_digit
WHERE customer."id" = values_with_check_digit."id";

CREATE UNIQUE INDEX IF NOT EXISTS "customers_barcode_key" ON "customers" ("barcode");
ALTER TABLE "customers" ALTER COLUMN "barcode" SET NOT NULL;
