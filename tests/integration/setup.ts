// Entegrasyon testleri ayrı bir test veritabanında çalışır. Uygulama kodu DATABASE_URL okuduğu için
// Prisma istemcisi oluşturulmadan önce test veritabanına yönlendirilir.
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

// Uygulamanın zorunlu ortam değişkenleri tanımlı değilse zararsız test değerleri kullanılır (CI'da tanımlıdır).
// Testler gerçek e-posta göndermez ve gerçek depoya yazmaz: SMTP ve S3 çağrıları ilgili testlerde taklit edilir.
const defaults: Record<string, string> = {
  APP_URL: "http://localhost:3000",
  S3_ENDPOINT: "http://localhost:9000",
  S3_REGION: "us-east-1",
  S3_ACCESS_KEY: "test",
  S3_SECRET_KEY: "test-secret",
  S3_BUCKET_PUBLIC: "gamejam-public",
  S3_BUCKET_PRIVATE: "gamejam-private",
  SMTP_HOST: "localhost",
  SMTP_PORT: "1025",
  MAIL_FROM: "Game Jam <noreply@gamejam.local>",
};
for (const [key, value] of Object.entries(defaults)) process.env[key] ??= value;
