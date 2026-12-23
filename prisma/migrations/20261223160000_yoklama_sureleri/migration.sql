-- Madde 20: yoklama süreleri kodda sabit değil, etkinlik ayarlarından değiştirilebilir. Varsayılanlar önceki sabit değerlerdir.
ALTER TABLE "EventSettings" ADD COLUMN "lateAfterMinutes" INTEGER NOT NULL DEFAULT 10;
ALTER TABLE "EventSettings" ADD COLUMN "checkInBeforeMinutes" INTEGER NOT NULL DEFAULT 15;
ALTER TABLE "EventSettings" ADD COLUMN "checkInAfterMinutes" INTEGER NOT NULL DEFAULT 15;
