// Yüklenen dosyaların güvenlik kontrolleri. Saf fonksiyonlar; birim testlidir.
//
// - Tarayıcının söylediği dosya türüne güvenilmez: dosyanın ilk baytlarına (imza) bakılır.
// - Her dosya türü için izinli biçimler ve en büyük boyut ayrı ayrı tanımlıdır.
// - Kullanıcının verdiği dosya adı depolamada yol olarak kullanılmaz; rastgele anahtar üretilir.

import { createHash, randomUUID } from "node:crypto";
import { ValidationError } from "@/lib/errors";

export type UploadKind = "transcript" | "image" | "material" | "game" | "video";

interface FormatRule {
  mime: string;
  ext: string;
  /** Dosyanın başında bulunması gereken imza baytları. */
  matches: (head: Uint8Array) => boolean;
}

const startsWith = (head: Uint8Array, bytes: number[], offset = 0) =>
  bytes.every((b, i) => head[offset + i] === b);

const PDF: FormatRule = { mime: "application/pdf", ext: "pdf", matches: (h) => startsWith(h, [0x25, 0x50, 0x44, 0x46, 0x2d]) };
const PNG: FormatRule = {
  mime: "image/png",
  ext: "png",
  matches: (h) => startsWith(h, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
};
const JPEG: FormatRule = { mime: "image/jpeg", ext: "jpg", matches: (h) => startsWith(h, [0xff, 0xd8, 0xff]) };
const WEBP: FormatRule = {
  mime: "image/webp",
  ext: "webp",
  matches: (h) => startsWith(h, [0x52, 0x49, 0x46, 0x46]) && startsWith(h, [0x57, 0x45, 0x42, 0x50], 8),
};

const ZIP: FormatRule = { mime: "application/zip", ext: "zip", matches: (h) => startsWith(h, [0x50, 0x4b, 0x03, 0x04]) };
const MP4: FormatRule = { mime: "video/mp4", ext: "mp4", matches: (h) => startsWith(h, [0x66, 0x74, 0x79, 0x70], 4) };

/** Office belgeleri de ZIP biçimindedir; dosya adının uzantısına göre doğru tür verilir. */
const ZIP_FAMILY: Record<string, string> = {
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const UPLOAD_RULES: Record<UploadKind, { label: string; maxBytes: number; formats: FormatRule[] }> = {
  transcript: { label: "Transkript", maxBytes: 10 * 1024 * 1024, formats: [PDF] },
  // SVG bilerek yok: içinde çalıştırılabilir kod bulunabilir.
  image: { label: "Görsel", maxBytes: 5 * 1024 * 1024, formats: [PNG, JPEG, WEBP] },
  // Eğitim materyali: not/sunum (PDF, PPTX, DOCX), kaynak kodu (ZIP), görsel, kısa video (MP4).
  material: { label: "Materyal", maxBytes: 25 * 1024 * 1024, formats: [PDF, ZIP, PNG, JPEG, MP4] },
  // HTML5 oyun: içinde index.html bulunan zip. İçeriği ayrıca kontrol edilir (games/html5.ts).
  game: { label: "Oyun dosyası", maxBytes: 25 * 1024 * 1024, formats: [ZIP] },
  // Galeri videosu: kısa MP4.
  video: { label: "Video", maxBytes: 25 * 1024 * 1024, formats: [MP4] },
};

export interface ValidatedUpload {
  mime: string;
  ext: string;
  sizeBytes: number;
  sha256: string;
  originalName: string;
}

/**
 * Dosyayı kontrol eder; uygun değilse alan hatasıyla ValidationError fırlatır.
 * `field`: formdaki alanın adı (hata o alanın altında gösterilir).
 */
export function validateUpload(
  kind: UploadKind,
  file: { name: string; size: number; bytes: Uint8Array },
  field: string,
): ValidatedUpload {
  const rule = UPLOAD_RULES[kind];
  const fail = (message: string): never => {
    throw new ValidationError(message, { [field]: [message] });
  };

  if (file.size === 0 || file.bytes.length === 0) fail(`${rule.label} dosyası boş.`);
  if (file.size > rule.maxBytes || file.bytes.length > rule.maxBytes) {
    fail(`${rule.label} en fazla ${Math.round(rule.maxBytes / 1024 / 1024)} MB olabilir.`);
  }

  const format =
    rule.formats.find((f) => f.matches(file.bytes.subarray(0, 16))) ??
    fail(`${rule.label} için izin verilen biçimler: ${rule.formats.map((f) => f.ext.toUpperCase()).join(", ")}.`);

  let { mime, ext } = format;
  if (format === ZIP && kind !== "game") {
    const nameExt = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (nameExt in ZIP_FAMILY) {
      mime = ZIP_FAMILY[nameExt];
      ext = nameExt;
    }
  }

  return {
    mime,
    ext,
    sizeBytes: file.bytes.length,
    sha256: createHash("sha256").update(file.bytes).digest("hex"),
    originalName: safeFileName(file.name, ext),
  };
}

/** Görüntüleme için güvenli dosya adı: yol parçaları ve kontrol karakterleri atılır. */
const FORBIDDEN_NAME_CHARS = new Set(['"', "<", ">", "|", ":", "*", "?"]);

export function safeFileName(name: string, ext: string): string {
  const lastPart = name.split(/[\\/]/).pop() ?? "";
  const cleaned = Array.from(lastPart)
    .filter((c) => {
      const code = c.codePointAt(0) ?? 0;
      return code > 31 && code !== 127 && !FORBIDDEN_NAME_CHARS.has(c);
    })
    .join("");
  const base = cleaned.replace(/\.[^.]*$/, "").trim().slice(0, 100) || "dosya";
  return `${base}.${ext}`;
}

/** Depolamadaki anahtar: tahmin edilemez ve kullanıcı girdisi içermez. */
export function storageKey(kind: UploadKind, ext: string, now: Date = new Date()): string {
  return `${kind}/${now.getUTCFullYear()}/${randomUUID()}.${ext}`;
}
