// Oyun dosyası bağlantısının imzası. Oyun ayrı adresten sunulduğu için oraya çerez gitmez;
// kimin oynayabileceğine ana uygulama karar verir ve süreli, imzalı bir bağlantı üretir.
// Token adres yolunun bir parçasıdır (/oyun-dosyasi/<token>/index.html); böylece oyunun
// kendi göreli bağlantıları (game.js, assets/...) da aynı token'la çalışır. Saf fonksiyonlar.

import { createHmac, timingSafeEqual } from "node:crypto";

export const GAME_TOKEN_TTL_MS = 2 * 60 * 60 * 1000;

const sign = (secret: string, versionId: string, expires: number) =>
  createHmac("sha256", secret).update(`game:${versionId}:${expires}`).digest("base64url");

export function createGameToken(secret: string, versionId: string, now: Date = new Date(), ttlMs = GAME_TOKEN_TTL_MS): string {
  const expires = Math.floor((now.getTime() + ttlMs) / 1000);
  return `${versionId}.${expires}.${sign(secret, versionId, expires)}`;
}

export function verifyGameToken(
  secret: string,
  token: string,
  now: Date = new Date(),
): { ok: true; versionId: string } | { ok: false; reason: "malformed" | "bad_signature" | "expired" } {
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed" };
  const [versionId, expiresText, signature] = parts;
  const expires = Number(expiresText);
  if (!/^[a-z0-9]+$/i.test(versionId) || !Number.isInteger(expires)) return { ok: false, reason: "malformed" };
  const expected = Buffer.from(sign(secret, versionId, expires));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: "bad_signature" };
  if (now.getTime() > expires * 1000) return { ok: false, reason: "expired" };
  return { ok: true, versionId };
}

export function gameTokenSecret(): string {
  const secret = process.env.GAME_TOKEN_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") throw new Error("GAME_TOKEN_SECRET ortam değişkeni tanımlı değil.");
  return "dev-game-secret-change-me-in-production";
}
