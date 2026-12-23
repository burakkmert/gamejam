// HTML5 oyun zip'ini ayrı oyun kovasına açar. Dosyalar çalıştırılmaz; yalnızca kopyalanır.
// (Göreli importlar bilerek: seed betiği de bu dosyayı kullanır.)

import { randomUUID } from "node:crypto";
import { unzipSync } from "fflate";
import { putGameObject } from "../../lib/storage/s3";
import { contentTypeFor, planHtml5Extraction, type ZipEntryInfo } from "./html5";

export class ZipRejectedError extends Error {}

export interface ExtractedGame {
  storagePrefix: string;
  entryPath: string;
  fileCount: number;
  totalBytes: number;
}

export async function extractHtml5Game(zip: Uint8Array): Promise<ExtractedGame> {
  // 1) Önce yalnızca başlıkları oku, hiçbir dosyayı açma.
  const entries: ZipEntryInfo[] = [];
  try {
    unzipSync(zip, {
      filter: (info) => {
        entries.push({ name: info.name, originalSize: info.originalSize });
        return false;
      },
    });
  } catch {
    throw new ZipRejectedError("Zip dosyası okunamadı ya da bozuk.");
  }

  const plan = planHtml5Extraction(entries, zip.length);
  if (!plan.ok) throw new ZipRejectedError(plan.error);

  // 2) Yalnızca plana giren dosyaları aç ve gerçek boyutların başlıktakiyle aynı olduğunu doğrula.
  const wanted = new Map(plan.files.map((f) => [f.source, f.target]));
  const declared = new Map(entries.map((e) => [e.name, e.originalSize]));
  let unzipped: Record<string, Uint8Array>;
  try {
    unzipped = unzipSync(zip, { filter: (info) => wanted.has(info.name) });
  } catch {
    throw new ZipRejectedError("Zip dosyası açılamadı.");
  }
  for (const [name, data] of Object.entries(unzipped)) {
    if (data.length !== declared.get(name)) throw new ZipRejectedError(`Zip başlığı ile içerik uyuşmuyor: ${name.slice(0, 80)}`);
  }

  // 3) Tahmin edilemez bir ön ekin altına yaz.
  const storagePrefix = `games/${randomUUID()}`;
  for (const [source, target] of wanted) {
    const data = unzipped[source];
    if (!data) continue;
    await putGameObject(`${storagePrefix}/${target}`, data, contentTypeFor(target));
  }
  return { storagePrefix, entryPath: plan.entryPath, fileCount: wanted.size, totalBytes: plan.totalBytes };
}
