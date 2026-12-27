// Doğrudan yükleme kuralları (saf; tarayıcıda ve sunucuda kullanılır, birim testlidir).
//
// Vercel'de bir isteğin gövdesi en fazla 4,5 MB olabilir. Dosyalar bu yüzden uygulama sunucusundan geçmez:
//   1. Tarayıcı /api/yukleme/hazirla'dan kısa süreli, imzalı bir yükleme adresi ister. Sunucu oturumu, yetkiyi,
//      hız sınırını, kotayı, alanı ve beyan edilen boyutu denetler; dosya için geçici bir anahtar ayırır.
//   2. Tarayıcı dosyayı bu adrese, doğrudan depoya (özel kova, "tmp/" altı) yükler.
//   3. Form dosya yerine yalnızca yükleme kimliğiyle /api/yukleme'ye gider. Sunucu geçici dosyayı okur, formun
//      kendi işleminde her zamanki denetimlerden (içerik imzası, boyut, tür, kota, virüs taraması) geçirir ve
//      kalıcı yerine yazar. Geçici dosya her durumda silinir; denetimden geçmemiş dosya hiçbir yerde kullanılmaz.

import { UPLOAD_RULES, type UploadKind } from "./validate";
import { DIRECT_UPLOAD_PREFIX, type UploadOperation } from "@/lib/upload-progress";

export { DIRECT_UPLOAD_PREFIX };

/** Yükleme adresi ve geçici kayıt bu kadar süre geçerlidir; sonra zamanlanmış iş siler. */
export const DIRECT_UPLOAD_TTL_MS = 15 * 60 * 1000;
/** İmzalı yükleme adresinin geçerlilik süresi (saniye). */
export const DIRECT_UPLOAD_URL_TTL_SECONDS = 10 * 60;
/** Geçici dosyaların kovadaki öneki. */
export const TEMP_PREFIX = "tmp/";
/** Kişi başına aynı anda bekleyebilecek geçici yükleme sayısı. */
export const MAX_PENDING_UPLOADS_PER_USER = 20;
/** Kişi başına saatte istenebilecek yükleme adresi. */
export const PREPARE_RATE_LIMIT = { limit: 60, windowMs: 60 * 60 * 1000 };

/** Her işlemde dosya kabul eden alanlar ve alanın alabileceği dosya türleri. */
export const UPLOAD_FIELDS: Record<UploadOperation, Record<string, UploadKind[]>> = {
  basvuru: { transcript: ["transcript"] },
  galeri: { file: ["image", "video"] },
  materyal: { file: ["material"] },
  "oyun-surumu": { zip: ["game"] },
  "oyun-bilgisi": { cover: ["image"], screenshot1: ["image"], screenshot2: ["image"], screenshot3: ["image"] },
  takim: { logo: ["image"] },
  "belge-sablonu": { background: ["image"] },
  sponsor: { logo: ["image"] },
  "tema-gorselleri": { logo: ["image"], cover: ["image"], background: ["image"] },
};

/** Alanın kabul ettiği en büyük boyut; alan bu işlemde yoksa null. */
export function maxBytesFor(operation: UploadOperation, field: string): number | null {
  const kinds = Object.hasOwn(UPLOAD_FIELDS[operation], field) ? UPLOAD_FIELDS[operation][field] : null;
  if (!kinds) return null;
  return Math.max(...kinds.map((k) => UPLOAD_RULES[k].maxBytes));
}

export interface PrepareRequest {
  field: string;
  name: string;
  size: number;
  type: string;
}

/** Hazırlık isteğinin biçimini ve beyan edilen boyutu denetler; hata metni ya da null döner. */
export function checkPrepareRequest(operation: UploadOperation, input: PrepareRequest): string | null {
  const max = maxBytesFor(operation, input.field);
  if (max === null) return "Bu formda böyle bir dosya alanı yok.";
  if (!Number.isInteger(input.size) || input.size <= 0) return "Dosya boş.";
  if (input.size > max) return `Dosya en fazla ${Math.round(max / 1024 / 1024)} MB olabilir.`;
  if (typeof input.name !== "string" || input.name.length === 0 || input.name.length > 255) return "Dosya adı geçersiz.";
  if (typeof input.type !== "string" || input.type.length > 255) return "Dosya türü geçersiz.";
  return null;
}

/** Tarayıcının bildirdiği türden yalnızca güvenli bir MIME değeri (depoya yazarken başlık olarak gider). */
export function safeContentType(type: string): string {
  return /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(type) ? type.toLowerCase() : "application/octet-stream";
}

/** Bağlı argümanlar tek metin olarak saklanır; kimlikler satır sonu içermez (parseUploadTarget). */
export function argsKey(args: string[]): string {
  return args.join("\n");
}
