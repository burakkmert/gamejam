// Oda görsellerinden (public/room/oda*.webp) sayfa başlarındaki küçük eşya izlerini keser.
// Görsel ya da TRACES değişirse yeniden çalıştırılır: npm run room:traces
// Çıktı: public/room/iz/<iz>-<gece|gunduz>.webp, 240x240.

import { mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { ROOM_H, ROOM_W, TRACES, traceSrc, type TraceId } from "../src/components/room/geometry";

const SIZE = 240;
const ROOT = path.resolve(import.meta.dirname, "..");
const SOURCES = { gece: "public/room/oda.webp", gunduz: "public/room/oda-gunduz.webp" } as const;
/** Çocuk oda görselinin parçası değildir; "kid" izinde bekleme pozu odadaki yerine (sol üst 1100, 650) bindirilir. */
const KID = { src: "public/room/idle.webp", left: 1100, top: 650, width: 900, height: 1000 };

async function main() {
  await mkdir(path.join(ROOT, "public/room/iz"), { recursive: true });
  for (const [theme, src] of Object.entries(SOURCES) as [keyof typeof SOURCES, string][]) {
    for (const [id, [l, t, r, b]] of Object.entries(TRACES) as [TraceId, readonly number[]][]) {
      if (l < 0 || t < 0 || r > ROOM_W || b > ROOM_H) throw new Error(`${id} kesiti görselin dışında`);
      const out = path.join(ROOT, "public", traceSrc(id, theme));
      let crop = sharp(path.join(ROOT, src)).extract({ left: l, top: t, width: r - l, height: b - t });
      if (id === "kid") {
        // Kesitin dışına taşan kısmı (bacakların altı) bindirmeden önce kesilir.
        const kid = await sharp(path.join(ROOT, KID.src))
          .resize(KID.width, KID.height)
          .extract({ left: l - KID.left, top: t - KID.top, width: r - l, height: b - t })
          .toBuffer();
        // sharp bindirmeyi yeniden boyutlandırmadan sonra yapar; önce ara görsele yazılır.
        const merged = await sharp(await crop.toBuffer()).composite([{ input: kid, left: 0, top: 0 }]).toBuffer();
        crop = sharp(merged);
      }
      await crop
        .resize(SIZE, SIZE, { fit: "cover" })
        .webp({ quality: 78 })
        .toFile(out);
      console.log(path.relative(ROOT, out));
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
