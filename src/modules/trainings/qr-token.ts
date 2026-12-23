// QR yoklama token'ı (kabul testi 08).
//
// Token = oturum kimliği + zaman penceresi + HMAC imzası. Pencere 60 saniyedir; ekrandaki QR
// her pencerede yenilenir. Sunucu yalnızca şu anki ve bir önceki pencerenin token'ını kabul eder,
// böylece bir QR en fazla iki dakika geçerlidir. İmza sayesinde token tahmin edilemez ve
// başka bir oturum için kullanılamaz. Bu dosya saf fonksiyonlardan oluşur; birim testlidir.

import { createHmac, timingSafeEqual } from "node:crypto";

export const QR_WINDOW_MS = 60 * 1000;

const windowOf = (time: number) => Math.floor(time / QR_WINDOW_MS);

function sign(secret: string, sessionId: string, window: number): string {
  return createHmac("sha256", secret).update(`attendance:${sessionId}:${window}`).digest("base64url");
}

export function createQrToken(secret: string, sessionId: string, now: Date = new Date()): string {
  const window = windowOf(now.getTime());
  return `${sessionId}.${window}.${sign(secret, sessionId, window)}`;
}

/** Ekrandaki QR'ın ne zaman yenileneceği (bir sonraki pencerenin başlangıcı). */
export function nextRefreshAt(now: Date = new Date()): Date {
  return new Date((windowOf(now.getTime()) + 1) * QR_WINDOW_MS);
}

export type QrCheck =
  | { ok: true; sessionId: string }
  | { ok: false; reason: "malformed" | "bad_signature" | "expired" };

export function verifyQrToken(secret: string, token: string, now: Date = new Date()): QrCheck {
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed" };
  const [sessionId, windowText, signature] = parts;
  const window = Number(windowText);
  if (!sessionId || !Number.isInteger(window)) return { ok: false, reason: "malformed" };

  const expected = Buffer.from(sign(secret, sessionId, window));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { ok: false, reason: "bad_signature" };
  }

  const current = windowOf(now.getTime());
  if (window !== current && window !== current - 1) return { ok: false, reason: "expired" };
  return { ok: true, sessionId };
}

export function qrSecret(): string {
  const secret = process.env.QR_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") throw new Error("QR_SECRET ortam değişkeni tanımlı değil.");
  return "dev-qr-secret-change-me-in-production";
}
