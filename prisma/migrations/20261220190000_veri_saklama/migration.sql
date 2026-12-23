-- Veri saklama/silme politikası: depodan silinen dosyalar ve kişisel verisi temizlenen başvurular işaretlenir.
ALTER TABLE "FileObject" ADD COLUMN "purgedAt" TIMESTAMP(3);
ALTER TABLE "Application" ADD COLUMN "personalDataPurgedAt" TIMESTAMP(3);
CREATE INDEX "FileObject_deletedAt_purgedAt_idx" ON "FileObject"("deletedAt", "purgedAt");
