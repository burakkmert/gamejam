// Oyunların sunulduğu ayrı adres (köken).

import { appUrl } from "@/lib/app-url";
import { createGameToken, gameTokenSecret } from "./token";

/**
 * GAMES_ORIGIN verilmişse o; verilmemişse yerel geliştirmede localhost yerine 127.0.0.1.
 * Tarayıcı için ikisi farklı kökendir: çerezler ve depolama paylaşılmaz.
 */
export function resolveGamesOrigin(appUrlValue: string, configured: string | undefined): string {
  if (configured) return new URL(configured).origin;
  const app = new URL(appUrlValue);
  if (app.hostname === "localhost") app.hostname = "127.0.0.1";
  return app.origin;
}

export function gamesOrigin(): string {
  return resolveGamesOrigin(appUrl(), process.env.GAMES_ORIGIN || undefined);
}

export function appOrigin(): string {
  return new URL(appUrl()).origin;
}

/** Oyun ayrı bir kökenden sunulabiliyor mu? Aynı kökense oyun hiç gösterilmez. */
export function hasSeparateGamesOrigin(): boolean {
  return gamesOrigin() !== appOrigin();
}

/** Oyunu oynatmak için süreli bağlantı. Erişim kontrolü bu fonksiyonu çağırmadan önce yapılmalıdır. */
export function gamePlayUrl(versionId: string, entryPath: string, now: Date = new Date()): string {
  const token = createGameToken(gameTokenSecret(), versionId, now);
  const path = entryPath.split("/").map(encodeURIComponent).join("/");
  return `${gamesOrigin()}/oyun-dosyasi/${token}/${path}`;
}

/**
 * İstek oyun adresine mi geldi? Oyun adresinde yalnızca /oyun-dosyasi sunulur (proxy.ts). Oyun adresi ana
 * adresle aynı alan adındaysa (ayrı köken yoksa) hayır.
 */
export function isGamesHost(host: string | null, games: string = gamesOrigin(), app: string = appUrl()): boolean {
  if (!host) return false;
  const gamesHost = new URL(games).host.toLowerCase();
  return gamesHost !== new URL(app).host.toLowerCase() && host.toLowerCase() === gamesHost;
}
