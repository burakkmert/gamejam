-- Kişisel e-postayla öğrenci kaydı: etkinlik ayarı (varsayılan kapalı) ve doğrulanmamış okul bilgileri.
-- Var olan satırlar etkilenmez: yeni sütunlar boş ya da false başlar.

-- AlterTable
ALTER TABLE "EventSettings" ADD COLUMN     "allowPersonalEmail" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "claimedStudentNumber" TEXT,
ADD COLUMN     "schoolEmail" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_schoolEmail_key" ON "User"("schoolEmail");

-- CreateIndex
CREATE UNIQUE INDEX "User_claimedStudentNumber_key" ON "User"("claimedStudentNumber");
