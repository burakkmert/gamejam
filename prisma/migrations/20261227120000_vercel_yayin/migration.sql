-- E-postadaki bağlantının geçerlilik sonu (süresi dolan bağlantı gönderilmez).
ALTER TABLE "EmailMessage" ADD COLUMN "expiresAt" TIMESTAMP(3);

-- Tarayıcının depoya doğrudan yüklediği, henüz denetlenmemiş dosyalar.
CREATE TABLE "PendingUpload" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "args" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "declaredSize" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingUpload_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PendingUpload_storageKey_key" ON "PendingUpload"("storageKey");
CREATE INDEX "PendingUpload_expiresAt_idx" ON "PendingUpload"("expiresAt");
CREATE INDEX "PendingUpload_userId_createdAt_idx" ON "PendingUpload"("userId", "createdAt");

ALTER TABLE "PendingUpload" ADD CONSTRAINT "PendingUpload_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
