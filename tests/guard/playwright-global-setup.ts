// Uçtan uca testlerden önce: test edilen adres ve `next start`'ın kullanacağı ortam (süreç ortamı + Next'in
// yüklediği .env dosyaları) yerel değilse hiçbir test başlamaz (local-only.ts).

import { assertLocalOnly, nextProductionEnv } from "./local-only";

export default function globalSetup() {
  // Süreç ortamı, dosyalardaki değerlerden önceliklidir (Next.js de böyle davranır).
  assertLocalOnly({ ...nextProductionEnv(process.cwd()), ...process.env }, "Playwright");
}
