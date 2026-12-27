// Depolama kovalarını oluşturur:  npm run storage:init
// Ayrıca özel kovaya tarayıcıdan doğrudan yükleme için CORS kuralı yazar (yalnızca APP_URL kökeni, yalnızca PUT).
import "dotenv/config";
import { appUrl } from "../src/lib/app-url";
import { ensureBuckets, ensureUploadCors } from "../src/lib/storage/s3";

async function main() {
  const created = await ensureBuckets();
  console.log(created.length ? `Oluşturulan kovalar: ${created.join(", ")}` : "Kovalar zaten hazır.");
  const origin = new URL(appUrl()).origin;
  try {
    await ensureUploadCors(origin);
    console.log(`Doğrudan yükleme için CORS: ${origin} (PUT).`);
  } catch (err) {
    console.warn("Kovaya CORS kuralı yazılamadı; tarayıcıdan doğrudan yükleme bu depoda çalışmayabilir.", err);
  }
}

main().catch((err) => {
  console.error("Depolamaya bağlanılamadı. 'docker compose up -d storage' çalışıyor mu?", err);
  process.exit(1);
});
