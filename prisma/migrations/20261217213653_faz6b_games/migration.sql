-- CreateEnum
CREATE TYPE "GameStatus" AS ENUM ('DRAFT', 'FINALIZED', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "GameVersionKind" AS ENUM ('HTML5', 'LINK');

-- CreateTable
CREATE TABLE "Game" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "genre" TEXT NOT NULL DEFAULT '',
    "engine" TEXT NOT NULL DEFAULT '',
    "technologies" TEXT NOT NULL DEFAULT '',
    "howToPlay" TEXT NOT NULL DEFAULT '',
    "videoUrl" TEXT,
    "githubUrl" TEXT,
    "downloadUrl" TEXT,
    "coverFileId" TEXT,
    "status" "GameStatus" NOT NULL DEFAULT 'DRAFT',
    "finalVersionId" TEXT,
    "finalizedAt" TIMESTAMP(3),
    "finalizedById" TEXT,
    "publishedAt" TIMESTAMP(3),
    "publishedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Game_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameVersion" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "kind" "GameVersionKind" NOT NULL,
    "zipFileId" TEXT,
    "storagePrefix" TEXT,
    "entryPath" TEXT,
    "fileCount" INTEGER NOT NULL DEFAULT 0,
    "totalBytes" INTEGER NOT NULL DEFAULT 0,
    "linkUrl" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameScreenshot" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameScreenshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameCredit" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,

    CONSTRAINT "GameCredit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Game_teamId_key" ON "Game"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "Game_slug_key" ON "Game"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Game_finalVersionId_key" ON "Game"("finalVersionId");

-- CreateIndex
CREATE INDEX "Game_eventId_status_idx" ON "Game"("eventId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "GameVersion_gameId_number_key" ON "GameVersion"("gameId", "number");

-- CreateIndex
CREATE INDEX "GameScreenshot_gameId_idx" ON "GameScreenshot"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "GameCredit_gameId_userId_key" ON "GameCredit"("gameId", "userId");

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_coverFileId_fkey" FOREIGN KEY ("coverFileId") REFERENCES "FileObject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_finalVersionId_fkey" FOREIGN KEY ("finalVersionId") REFERENCES "GameVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameVersion" ADD CONSTRAINT "GameVersion_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameVersion" ADD CONSTRAINT "GameVersion_zipFileId_fkey" FOREIGN KEY ("zipFileId") REFERENCES "FileObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameVersion" ADD CONSTRAINT "GameVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameScreenshot" ADD CONSTRAINT "GameScreenshot_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameScreenshot" ADD CONSTRAINT "GameScreenshot_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "FileObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameCredit" ADD CONSTRAINT "GameCredit_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameCredit" ADD CONSTRAINT "GameCredit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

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
