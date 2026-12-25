CREATE TYPE "CreditStatus" AS ENUM ('OPEN', 'PAID');

CREATE TABLE "credit_records" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "dueDate" TIMESTAMP(3),
    "note" TEXT,
    "status" "CreditStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "paidAt" TIMESTAMP(3),
    CONSTRAINT "credit_records_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "credit_payments" (
    "id" TEXT NOT NULL,
    "creditId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "credit_payments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "credit_records_status_createdAt_idx" ON "credit_records"("status", "createdAt");
CREATE INDEX "credit_payments_creditId_createdAt_idx" ON "credit_payments"("creditId", "createdAt");
ALTER TABLE "credit_payments" ADD CONSTRAINT "credit_payments_creditId_fkey" FOREIGN KEY ("creditId") REFERENCES "credit_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;
