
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
