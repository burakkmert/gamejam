// HTML5 oyun zip'inin güvenlik kontrolleri ve oyun dosyalarının sunulma kuralları.
// Saf fonksiyonlar; birim testlidir (kabul testi 23).
//
// - Zip ayrı bir depolama kovasına açılır ve uygulamadan farklı bir adresten (köken) sunulur.
// - Sayfada <iframe sandbox="allow-scripts"> ile gösterilir: allow-same-origin olmadığı için
//   oyun kendi kökenine bile sahip olmaz; çerezlere, localStorage'a ve ana sitenin verisine erişemez.
// - Oyun dosyaları sunucuda asla çalıştırılmaz; yalnızca baytlar olduğu gibi gönderilir.

export const GAME_IFRAME_SANDBOX = "allow-scripts";

export const ZIP_LIMITS = {
  maxEntries: 1000,
  maxFileBytes: 50 * 1024 * 1024,
  maxTotalBytes: 150 * 1024 * 1024,
  /** Açılmış boyut / zip boyutu. Çok yüksek oran "zip bombası" işaretidir. */
  maxRatio: 100,
} as const;

/** Sunucuda çalıştırılabilir ya da oyunla ilgisi olmayan dosyalar zip'te kabul edilmez. */
const BLOCKED_EXTENSIONS = new Set(["exe", "dll", "bat", "cmd", "com", "msi", "scr", "ps1", "sh", "php", "jsp", "asp", "aspx", "cgi", "htaccess"]);

/** İşletim sistemlerinin eklediği gereksiz dosyalar sessizce atlanır. */
const isJunk = (name: string) => name.startsWith("__MACOSX/") || name.split("/").pop() === ".DS_Store" || name.split("/").pop() === "Thumbs.db";

export interface ZipEntryInfo {
  name: string;
  /** Zip başlığında yazan açılmış boyut. */
  originalSize: number;
}

export type ExtractionPlan =
  | { ok: true; files: { source: string; target: string }[]; entryPath: string; totalBytes: number }
  | { ok: false; error: string };

/** Yol güvenli mi? "../", mutlak yol, ters bölü, sürücü harfi ve kontrol karakterleri reddedilir. */
export function isSafeEntryName(name: string): boolean {
  if (!name || name.length > 300) return false;
  if (name.includes("\\") || name.startsWith("/") || /^[a-zA-Z]:/.test(name)) return false;
  if ([...name].some((c) => (c.codePointAt(0) ?? 0) < 32)) return false;
  return name.split("/").every((part) => part !== ".." && part !== ".");
}

const extensionOf = (path: string) => {
  const last = path.split("/").pop() ?? "";
  const dot = last.lastIndexOf(".");
  return dot > 0 ? last.slice(dot + 1).toLowerCase() : last.startsWith(".") ? last.slice(1).toLowerCase() : "";
};

/**
 * Zip içeriğinden açma planı çıkarır. Dosyalar açılmadan önce, zip başlığındaki bilgilere göre çalışır;
 * açıldıktan sonra gerçek boyutların başlıktakiyle aynı olduğu ayrıca kontrol edilir.
 */
export function planHtml5Extraction(entries: readonly ZipEntryInfo[], zipBytes: number): ExtractionPlan {
  const files = entries.filter((e) => !e.name.endsWith("/") && !isJunk(e.name));
  if (files.length === 0) return { ok: false, error: "Zip dosyası boş." };
  if (files.length > ZIP_LIMITS.maxEntries) return { ok: false, error: `Zip'te en fazla ${ZIP_LIMITS.maxEntries} dosya olabilir.` };

  for (const f of files) {
    if (!isSafeEntryName(f.name)) return { ok: false, error: `Güvenli olmayan dosya yolu: ${f.name.slice(0, 80)}` };
    if (BLOCKED_EXTENSIONS.has(extensionOf(f.name))) return { ok: false, error: `İzin verilmeyen dosya türü: ${f.name.slice(0, 80)}` };
    if (f.originalSize < 0 || f.originalSize > ZIP_LIMITS.maxFileBytes) {
      return { ok: false, error: `Tek dosya en fazla ${ZIP_LIMITS.maxFileBytes / 1024 / 1024} MB olabilir: ${f.name.slice(0, 80)}` };
    }
  }
  const totalBytes = files.reduce((s, f) => s + f.originalSize, 0);
  if (totalBytes > ZIP_LIMITS.maxTotalBytes) {
    return { ok: false, error: `Açılmış oyun en fazla ${ZIP_LIMITS.maxTotalBytes / 1024 / 1024} MB olabilir.` };
  }
  if (zipBytes > 0 && totalBytes / zipBytes > ZIP_LIMITS.maxRatio) {
    return { ok: false, error: "Zip dosyası olağandışı sıkıştırılmış (zip bombası şüphesi); kabul edilmedi." };
  }

  // index.html kökte olmalı ya da bütün dosyalar tek bir klasörün içindeyse o klasörün kökünde.
  let prefix = "";
  if (!files.some((f) => f.name === "index.html")) {
    const tops = new Set(files.map((f) => (f.name.includes("/") ? f.name.split("/")[0] : "")));
    const [top] = [...tops];
    if (tops.size === 1 && top && files.some((f) => f.name === `${top}/index.html`)) prefix = `${top}/`;
    else return { ok: false, error: "Zip'in kökünde index.html bulunamadı." };
  }

  return {
    ok: true,
    files: files.map((f) => ({ source: f.name, target: f.name.slice(prefix.length) })),
    entryPath: "index.html",
    totalBytes,
  };
}

const CONTENT_TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json",
  txt: "text/plain; charset=utf-8",
  wasm: "application/wasm",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  wav: "audio/wav",
  mp4: "video/mp4",
  webm: "video/webm",
  ttf: "font/ttf",
  otf: "font/otf",
  woff: "font/woff",
  woff2: "font/woff2",
};

export function contentTypeFor(path: string): string {
  return CONTENT_TYPES[extensionOf(path)] ?? "application/octet-stream";
}

/**
 * Oyun dosyalarının cevap başlıkları.
 * - CSP sandbox: dosya doğrudan açılsa bile tarayıcı onu ayrı (opak) kökende çalıştırır.
 * - frame-ancestors: oyun yalnızca uygulamanın sayfalarına gömülebilir.
 * - nosniff: tarayıcı dosya türünü tahmin etmez.
 * - CORS: opak kökenli oyun kendi dosyalarını (wasm, modül, veri) okuyabilsin; çerez gönderilmez.
 */
export function gameFileHeaders(path: string, appOrigin: string): Record<string, string> {
  return {
    "Content-Type": contentTypeFor(path),
    "Content-Security-Policy": `sandbox ${GAME_IFRAME_SANDBOX}; frame-ancestors ${appOrigin}`,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "private, max-age=300",
  };
}
