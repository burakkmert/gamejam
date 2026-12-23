
-- Oyun sürümleri değiştirilemez ve silinemez; teslim zamanı ve içerik kanıt olarak kalır.
-- Kesinleşmiş ya da yayınlanmış oyuna yeni sürüm eklenemez (kabul testi 13).
-- Uygulama kodundaki kontrole ek olarak veritabanı da bunu zorlar.
CREATE OR REPLACE FUNCTION game_version_guard() RETURNS trigger AS $$
DECLARE
  game_status TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT status INTO game_status FROM "Game" WHERE id = NEW."gameId";
    IF game_status IS DISTINCT FROM 'DRAFT' THEN
      RAISE EXCEPTION 'Kesinleşmiş oyuna yeni sürüm eklenemez (game=%)', NEW."gameId";
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Oyun sürümü değiştirilemez ya da silinemez (id=%)', OLD.id;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER game_version_guard_trigger
BEFORE INSERT OR UPDATE OR DELETE ON "GameVersion"
FOR EACH ROW EXECUTE FUNCTION game_version_guard();

-- Kesinleşen sürüm değiştirilemez; oyun taslağa geri döndürülemez.
CREATE OR REPLACE FUNCTION game_final_guard() RETURNS trigger AS $$
BEGIN
  IF OLD.status <> 'DRAFT' THEN
    IF NEW."finalVersionId" IS DISTINCT FROM OLD."finalVersionId" OR NEW.status = 'DRAFT' THEN
      RAISE EXCEPTION 'Kesinleşmiş sürüm değiştirilemez (game=%)', OLD.id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER game_final_guard_trigger
BEFORE UPDATE ON "Game"
FOR EACH ROW EXECUTE FUNCTION game_final_guard();
