// Depolama kovalarını oluşturur:  npm run storage:init
import "dotenv/config";
import { ensureBuckets } from "../src/lib/storage/s3";

ensureBuckets()
  .then((created) => {
    console.log(created.length ? `Oluşturulan kovalar: ${created.join(", ")}` : "Kovalar zaten hazır.");
  })
  .catch((err) => {
    console.error("Depolamaya bağlanılamadı. 'docker compose up -d storage' çalışıyor mu?", err);
    process.exit(1);
  });
