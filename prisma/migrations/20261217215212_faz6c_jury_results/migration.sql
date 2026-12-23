-- CreateEnum
CREATE TYPE "EvaluationStatus" AS ENUM ('DRAFT', 'SUBMITTED');

-- CreateEnum
CREATE TYPE "AwardKind" AS ENUM ('JURY_RANK', 'PUBLIC_VOTE', 'MANUAL');

-- AlterTable
ALTER TABLE "EventSettings" ADD COLUMN     "tieBreakCriterionId" TEXT;

-- CreateTable
CREATE TABLE "JuryCriterion" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "minScore" INTEGER NOT NULL,
    "maxScore" INTEGER NOT NULL,
    "weight" INTEGER NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "JuryCriterion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JuryAssignment" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "juryUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JuryAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JuryEvaluation" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "juryUserId" TEXT NOT NULL,
    "status" "EvaluationStatus" NOT NULL DEFAULT 'DRAFT',
    "comment" TEXT NOT NULL DEFAULT '',
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JuryEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JuryScore" (
    "id" TEXT NOT NULL,
    "evaluationId" TEXT NOT NULL,
    "criterionId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,

    CONSTRAINT "JuryScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AwardCategory" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "AwardKind" NOT NULL,
    "rank" INTEGER,
    "gameId" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AwardCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicVote" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicVote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateLimitHit" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RateLimitHit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "JuryCriterion_eventId_idx" ON "JuryCriterion"("eventId");

-- CreateIndex
CREATE INDEX "JuryAssignment_eventId_juryUserId_idx" ON "JuryAssignment"("eventId", "juryUserId");

-- CreateIndex
CREATE UNIQUE INDEX "JuryAssignment_gameId_juryUserId_key" ON "JuryAssignment"("gameId", "juryUserId");

-- CreateIndex
CREATE INDEX "JuryEvaluation_eventId_status_idx" ON "JuryEvaluation"("eventId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "JuryEvaluation_gameId_juryUserId_key" ON "JuryEvaluation"("gameId", "juryUserId");

-- CreateIndex
CREATE UNIQUE INDEX "JuryScore_evaluationId_criterionId_key" ON "JuryScore"("evaluationId", "criterionId");

-- CreateIndex
CREATE INDEX "AwardCategory_eventId_idx" ON "AwardCategory"("eventId");

-- CreateIndex
CREATE INDEX "PublicVote_gameId_idx" ON "PublicVote"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "PublicVote_eventId_userId_key" ON "PublicVote"("eventId", "userId");

-- CreateIndex
CREATE INDEX "RateLimitHit_key_createdAt_idx" ON "RateLimitHit"("key", "createdAt");

-- AddForeignKey
ALTER TABLE "JuryCriterion" ADD CONSTRAINT "JuryCriterion_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryAssignment" ADD CONSTRAINT "JuryAssignment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryAssignment" ADD CONSTRAINT "JuryAssignment_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryAssignment" ADD CONSTRAINT "JuryAssignment_juryUserId_fkey" FOREIGN KEY ("juryUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryEvaluation" ADD CONSTRAINT "JuryEvaluation_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryEvaluation" ADD CONSTRAINT "JuryEvaluation_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryEvaluation" ADD CONSTRAINT "JuryEvaluation_juryUserId_fkey" FOREIGN KEY ("juryUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryScore" ADD CONSTRAINT "JuryScore_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "JuryEvaluation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryScore" ADD CONSTRAINT "JuryScore_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "JuryCriterion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AwardCategory" ADD CONSTRAINT "AwardCategory_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AwardCategory" ADD CONSTRAINT "AwardCategory_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicVote" ADD CONSTRAINT "PublicVote_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicVote" ADD CONSTRAINT "PublicVote_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicVote" ADD CONSTRAINT "PublicVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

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
