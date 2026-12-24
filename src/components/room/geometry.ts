// Oyun odasının ölçüleri: oda görseli (public/room/oda.webp) 4480x1840 pikseldir ve bütün
// konumlar bu pikseller üzerinden verilir. Saf hesaplar; tarayıcıya ihtiyaç duymadan test edilir.

export const ROOM_W = 4480;
export const ROOM_H = 1840;

/** TV ekranının içerik ölçüsü; ekran bu boyutta çizilir, sonra eğik TV'ye oturtulur. */
export const TV_W = 1920;
export const TV_H = 1080;

/** TV ekranının görseldeki köşeleri: sol üst, sağ üst, sağ alt, sol alt. */
export const TV_QUAD = [
  [1939.49, 536.59],
  [3209.92, 517.04],
  [3196.69, 1253.49],
  [1943.29, 1219.32],
] as const;

/** Dikdörtgen ekranı (TV_W x TV_H) dört köşeye oturtan CSS matrix3d dönüşümü. */
export function tvTransform(): string {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = TV_QUAD;
  const a = x1 - x2;
  const b = x3 - x2;
  const c = x0 - x1 + x2 - x3;
  const d = y1 - y2;
  const e = y3 - y2;
  const f = y0 - y1 + y2 - y3;
  const det = a * e - b * d;
  const g = (c * e - b * f) / det;
  const h = (a * f - c * d) / det;
  const m = [
    (x1 - x0 + g * x1) / TV_W, (y1 - y0 + g * y1) / TV_W, 0, g / TV_W,
    (x3 - x0 + h * x3) / TV_H, (y3 - y0 + h * y3) / TV_H, 0, h / TV_H,
    0, 0, 1, 0,
    x0, y0, 0, 1,
  ];
  return `matrix3d(${m.map((v) => Number(v.toFixed(9))).join(",")})`;
}

export type Box = readonly [left: number, top: number, right: number, bottom: number];

/** Odada duran, panel açan eşyalar. TV'deki bölgeler (stage, desks) TV menüsündedir. */
export type ObjectZone = "gallery" | "arcade" | "jury" | "program" | "archive";

export interface RoomObject {
  /** Tıklanabilir alan. */
  box: Box;
  /** Eşya açıldığında kameranın göstereceği alan. */
  view: Box;
  /** Panelin açıldığı yan: eşya solda duruyorsa panel sağda açılır. */
  side: "l" | "r";
  /** Odadaki ışığın rengi (eşya açılınca). */
  tint: string;
}

export const OBJECTS: Record<ObjectZone, RoomObject> = {
  gallery: { box: [120, 357, 1264, 674], view: [60, 250, 1330, 1150], side: "r", tint: "#25b8ff" },
  arcade: { box: [181, 783, 952, 1503], view: [60, 680, 1080, 1600], side: "r", tint: "#ff3d9a" },
  jury: { box: [3447, 701, 3927, 1465], view: [3300, 600, 4060, 1560], side: "l", tint: "#ffa51f" },
  program: { box: [3904, 705, 4441, 1210], view: [3700, 600, 4470, 1450], side: "l", tint: "#8b5cff" },
  archive: { box: [3670, 1358, 4361, 1646], view: [3560, 1150, 4470, 1760], side: "l", tint: "#ff9a2e" },
};

/** Sol/sağ ok tuşlarıyla odada gezinme sırası; "home" odanın tamamıdır. */
export const WALK_ORDER = ["gallery", "arcade", "home", "jury", "program", "archive"] as const;
export type WalkStop = (typeof WALK_ORDER)[number];

export function isObjectZone(id: string): id is ObjectZone {
  return id in OBJECTS;
}

export interface Camera {
  x: number;
  y: number;
  scale: number;
}

export type CameraTarget = { kind: "home" } | { kind: "tv"; withPanel?: boolean } | { kind: "object"; id: ObjectZone };

/**
 * Kameranın konumu: görünen alanı (w x h) dolduracak ölçek ve kaydırma.
 * "tall" telefon gibi dik ekranlardır; orada panel odanın altına açılır, yan tarafta yer ayrılmaz.
 */
export function cameraFor(target: CameraTarget, w: number, h: number, tall: boolean): Camera {
  const object = target.kind === "object" ? OBJECTS[target.id] : null;
  let r: Box = object
    ? object.view
    : target.kind === "tv"
      ? tall
        ? [1880, 480, 3270, 1300]
        : [1330, 440, 3330, 1500]
      : tall
        ? [1080, 380, 3290, 1640]
        : [700, 60, 3960, 1800];
  let ax = 0;
  let aw = w;
  const panel = object !== null || (target.kind === "tv" && target.withPanel === true);
  if (panel && !tall) {
    const p = Math.min(520, w * 0.44) + 30;
    aw = w - p;
    ax = object?.side === "l" ? p : 0;
    if (!object) r = [1880, 430, 3270, 1330];
  }
  let s = Math.min(aw / (r[2] - r[0]), h / (r[3] - r[1]));
  if (target.kind === "home" && !tall) s = Math.max(s, Math.min(h / 1660, w / 2900));
  s = Math.max(s, w / ROOM_W, h / ROOM_H);
  let x = ax + aw / 2 - ((r[0] + r[2]) / 2) * s;
  let y = h / 2 - ((r[1] + r[3]) / 2) * s;
  x = Math.min(0, Math.max(w - ROOM_W * s, x));
  y = Math.min(0, Math.max(h - ROOM_H * s, y));
  return { x, y, scale: s };
}

/** Kaydırma ve ölçek ekranın dışına taşmadan uygulanabiliyor mu (görsel her zaman alanı doldurur)? */
export function coversView(c: Camera, w: number, h: number): boolean {
  const eps = 0.5;
  return c.x <= eps && c.y <= eps && c.x + ROOM_W * c.scale >= w - eps && c.y + ROOM_H * c.scale >= h - eps;
}

/** Diğer sayfaların başında duran küçük eşya izinin odadaki kare kesiti (bkz. scripts/room-traces.ts). */
export type TraceId = ObjectZone | "tv" | "kid";

export const TRACES: Record<TraceId, Box> = {
  gallery: [120, 300, 760, 940],
  arcade: [200, 760, 940, 1500],
  jury: [3330, 720, 4050, 1440],
  program: [3880, 640, 4460, 1220],
  archive: [3630, 1180, 4400, 1750],
  tv: [1900, 300, 3250, 1650],
  kid: [1100, 650, 2000, 1550],
};

/** İz görsellerinin public altındaki adresi; tema başına bir dosya, yalnızca kullanılan indirilir. */
export function traceSrc(id: TraceId, theme: "gece" | "gunduz"): string {
  return `/room/iz/${id}-${theme}.webp`;
}
