
-- Onaylanmış jüri değerlendirmesi ve puanları değiştirilemez, silinemez (kabul testi 14).
-- Uygulama kodundaki kontrole ek olarak veritabanı da bunu zorlar.
CREATE OR REPLACE FUNCTION jury_evaluation_guard() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'SUBMITTED' THEN
    RAISE EXCEPTION 'Onaylanmış jüri değerlendirmesi değiştirilemez (id=%)', OLD.id;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  -- Değerlendirme başka jüriye ya da oyuna taşınamaz.
  IF NEW."juryUserId" IS DISTINCT FROM OLD."juryUserId" OR NEW."gameId" IS DISTINCT FROM OLD."gameId" THEN
    RAISE EXCEPTION 'Değerlendirmenin sahibi değiştirilemez (id=%)', OLD.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER jury_evaluation_guard_trigger
BEFORE UPDATE OR DELETE ON "JuryEvaluation"
FOR EACH ROW EXECUTE FUNCTION jury_evaluation_guard();

CREATE OR REPLACE FUNCTION jury_score_guard() RETURNS trigger AS $$
DECLARE
  eval_id TEXT;
  eval_status TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    eval_id := OLD."evaluationId";
  ELSE
    eval_id := NEW."evaluationId";
  END IF;
  SELECT status INTO eval_status FROM "JuryEvaluation" WHERE id = eval_id;
  IF eval_status = 'SUBMITTED' THEN
    RAISE EXCEPTION 'Onaylanmış değerlendirmenin puanı değiştirilemez (evaluation=%)', eval_id;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER jury_score_guard_trigger
BEFORE INSERT OR UPDATE OR DELETE ON "JuryScore"
FOR EACH ROW EXECUTE FUNCTION jury_score_guard();
