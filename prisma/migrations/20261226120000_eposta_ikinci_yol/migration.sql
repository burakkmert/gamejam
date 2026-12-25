-- Kişisel e-posta yolu artık her zaman açık: etkinlik ayarı kaldırıldı. Yalnızca bu ayar sütunu silinir;
-- hesaplardaki beyan alanları (User.schoolEmail, User.claimedStudentNumber) ve başvurular değişmez.
ALTER TABLE "EventSettings" DROP COLUMN "allowPersonalEmail";

-- Kayıtta açılan oturum işareti (doğrulanmamış hesabın adresini şifresiz değiştirebilen tek oturum).
-- Var olan oturumlar false olur; onlardan adres değişikliği şifre ister.
ALTER TABLE "Session" ADD COLUMN "viaRegistration" BOOLEAN NOT NULL DEFAULT false;
