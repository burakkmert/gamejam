// Yükleme ilerlemesi: dosya yüklenen formlar JavaScript açıkken /api/yukleme adresine XMLHttpRequest ile
// gönderilir; tarayıcının gerçek yükleme olayları (upload.onprogress) yüzde olarak gösterilir.
// Route handler formun kendi server action'ını aynen çağırır (bkz. app/api/yukleme/route.ts).
// Bu dosya hem tarayıcıda hem sunucuda kullanılır; yalnızca saf tanımlar içerir.

/** İlerleme gösterilen yükleme işlemleri ve her birinin formdan gelen bağlı argüman sayısı. */
export const UPLOAD_OPERATIONS = {
  basvuru: 1, // submitApplicationAction(eventId)
  galeri: 1, // uploadAction(eventId)
  materyal: 2, // addMaterialAction(eventId, sessionId)
  "oyun-surumu": 2, // uploadHtml5Action(eventId, teamId)
  "oyun-bilgisi": 2, // saveGameAction(eventId, teamId)
  takim: 2, // updateTeamAction(eventId, teamId)
  "belge-sablonu": 2, // saveCertificateTemplateAction(eventId, type)
  sponsor: 2, // updateSponsorFinanceAction(eventId, sponsorId)
  "tema-gorselleri": 1, // saveThemeImagesAction(eventId)
} as const;

export type UploadOperation = keyof typeof UPLOAD_OPERATIONS;

export interface UploadTarget {
  islem: UploadOperation;
  args: string[];
}

export const UPLOAD_ENDPOINT = "/api/yukleme";

/**
 * Dosyalar uygulama sunucusundan geçmez (Vercel'de istek gövdesi en fazla 4,5 MB): tarayıcı önce bu adresten
 * kısa süreli imzalı bir yükleme adresi alır, dosyayı doğrudan depoya yükler (lib/storage/direct-upload.ts).
 */
export const PREPARE_ENDPOINT = "/api/yukleme/hazirla";

/** Formda dosyanın yerine gönderilen alanın adı: "__yukleme:<alan>" = yükleme kimliği. */
export const DIRECT_UPLOAD_PREFIX = "__yukleme:";

/** Hazırlık cevabı: dosyanın PUT ile gönderileceği adres ve başlıklar. */
export interface PreparedUpload {
  id: string;
  url: string;
  headers: Record<string, string>;
}

export function uploadUrl(target: UploadTarget): string {
  const params = new URLSearchParams({ islem: target.islem });
  for (const a of target.args) params.append("a", a);
  return `${UPLOAD_ENDPOINT}?${params}`;
}

/** Adresten işlemi ve argümanları okur; tanımsız işlem ya da yanlış sayıda argüman null döner. */
export function parseUploadTarget(search: URLSearchParams): UploadTarget | null {
  const islem = search.get("islem");
  if (!islem || !Object.hasOwn(UPLOAD_OPERATIONS, islem)) return null;
  const args = search.getAll("a");
  const op = islem as UploadOperation;
  if (args.length !== UPLOAD_OPERATIONS[op] || args.some((a) => a.length === 0 || a.length > 200)) return null;
  return { islem: op, args };
}

/**
 * İsteğin bu sitenin sayfasından geldiğini doğrular (CSRF'e karşı). Tarayıcı POST isteğinde Origin başlığını
 * her zaman gönderir; başlık yoksa ya da uygulamanın adresiyle aynı köken değilse istek reddedilir.
 */
export function isSameOrigin(origin: string | null, appUrl: string): boolean {
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(appUrl).origin;
  } catch {
    return false;
  }
}

/** Yüklenen bayttan tam sayı yüzde (0–100). Toplam bilinmiyorsa null. */
export function uploadPercent(loaded: number, total: number): number | null {
  if (!Number.isFinite(total) || total <= 0) return null;
  return Math.max(0, Math.min(100, Math.floor((loaded / total) * 100)));
}
