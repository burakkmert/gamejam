-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('PENDING', 'APPROVED', 'PAID');

-- CreateEnum
CREATE TYPE "CreativeKind" AS ENUM ('CONCEPT', 'COLOR', 'SENTENCE');

-- AlterTable
ALTER TABLE "EventSettings" ADD COLUMN     "creativeDeadline" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TrainingSession" ADD COLUMN     "actualMinutes" INTEGER;

-- CreateTable
CREATE TABLE "RateCard" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "role" "TrainingStaffRole" NOT NULL,
    "userId" TEXT,
    "sessionId" TEXT,
    "hourlyRate" DECIMAL(10,2) NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RateCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payout" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "TrainingStaffRole" NOT NULL,
    "minutes" INTEGER NOT NULL,
    "hourlyRate" DECIMAL(10,2),
    "amount" DECIMAL(12,2),
    "status" "PayoutStatus" NOT NULL DEFAULT 'PENDING',
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "paidAt" TIMESTAMP(3),
    "paymentNote" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayoutAdjustment" (
    "id" TEXT NOT NULL,
    "payoutId" TEXT NOT NULL,
    "amountDelta" DECIMAL(12,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayoutAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreativeInputType" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "kind" "CreativeKind" NOT NULL,
    "label" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CreativeInputType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreativeInput" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "typeId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreativeInput_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RateCard_eventId_role_idx" ON "RateCard"("eventId", "role");

-- CreateIndex
CREATE INDEX "Payout_eventId_userId_idx" ON "Payout"("eventId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Payout_sessionId_userId_key" ON "Payout"("sessionId", "userId");

-- CreateIndex
CREATE INDEX "PayoutAdjustment_payoutId_idx" ON "PayoutAdjustment"("payoutId");

-- CreateIndex
CREATE INDEX "CreativeInputType_eventId_idx" ON "CreativeInputType"("eventId");

-- CreateIndex
CREATE INDEX "CreativeInput_eventId_userId_idx" ON "CreativeInput"("eventId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "CreativeInput_userId_typeId_position_key" ON "CreativeInput"("userId", "typeId", "position");

-- AddForeignKey
ALTER TABLE "RateCard" ADD CONSTRAINT "RateCard_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RateCard" ADD CONSTRAINT "RateCard_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RateCard" ADD CONSTRAINT "RateCard_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "TrainingSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "TrainingSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayoutAdjustment" ADD CONSTRAINT "PayoutAdjustment_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "Payout"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayoutAdjustment" ADD CONSTRAINT "PayoutAdjustment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreativeInputType" ADD CONSTRAINT "CreativeInputType_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreativeInput" ADD CONSTRAINT "CreativeInput_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreativeInput" ADD CONSTRAINT "CreativeInput_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreativeInput" ADD CONSTRAINT "CreativeInput_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "CreativeInputType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Onaylı ya da ödenmiş hakediş değiştirilemez ve silinemez (kabul testi 17).
-- Uygulama kodundaki kontrole ek olarak veritabanı da bunu zorlar: kod hatası ya da
-- doğrudan SQL ile bile onaylı tutar değiştirilemez. İzin verilen tek değişiklik
-- APPROVED -> PAID geçişi ve ödeme bilgileridir.
CREATE OR REPLACE FUNCTION payout_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'PENDING' THEN
      RAISE EXCEPTION 'Onaylı hakediş silinemez (id=%)', OLD.id;
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status <> 'PENDING' THEN
    IF NEW.minutes IS DISTINCT FROM OLD.minutes
       OR NEW."hourlyRate" IS DISTINCT FROM OLD."hourlyRate"
       OR NEW.amount IS DISTINCT FROM OLD.amount
       OR NEW."userId" IS DISTINCT FROM OLD."userId"
       OR NEW."sessionId" IS DISTINCT FROM OLD."sessionId"
       OR NEW."approvedAt" IS DISTINCT FROM OLD."approvedAt"
       OR (OLD.status = 'PAID' AND NEW.status <> 'PAID')
       OR (OLD.status = 'APPROVED' AND NEW.status NOT IN ('APPROVED', 'PAID')) THEN
      RAISE EXCEPTION 'Onaylı hakediş değiştirilemez; düzeltme kaydı ekleyin (id=%)', OLD.id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER payout_guard_trigger
BEFORE UPDATE OR DELETE ON "Payout"
FOR EACH ROW EXECUTE FUNCTION payout_guard();

-- Düzeltme kayıtları da değiştirilemez ve silinemez; yanlış düzeltme yeni bir düzeltmeyle geri alınır.
CREATE OR REPLACE FUNCTION payout_adjustment_guard() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Hakediş düzeltme kaydı değiştirilemez ya da silinemez';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER payout_adjustment_guard_trigger
BEFORE UPDATE OR DELETE ON "PayoutAdjustment"
FOR EACH ROW EXECUTE FUNCTION payout_adjustment_guard();
