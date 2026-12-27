// Testler yalnızca yerel veritabanına, depoya ve e-posta sunucusuna bağlanır.
//
// Vitest ve Playwright başlamadan önce bu kontrol çalışır (tests/guard/*-global-setup.ts): adreslerden biri
// yerel değilse (ör. canlı Supabase, Gmail SMTP) testler hiç başlamadan durur. Hata iletisinde değişkenin adı ve
// sunucu adı yazar; değerin kendisi (şifre, anahtar) yazılmaz.
//
// Uçtan uca testlerde uygulama `next start` ile başlar ve Next.js ortam dosyalarını kendisi yükler
// (.env, .env.production, .env.local, .env.production.local). Bu dosyalar da denetlenir: canlının anahtarları
// bu adlardan birinde durursa yerel sunucu canlıya bağlanırdı.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "dotenv";

/** Bağlantı adresi taşıyan değişkenler. Boşsa sorun yoktur (o servis kullanılmaz ya da varsayılan yereldir). */
export const GUARDED_KEYS = [
  "DATABASE_URL",
  "TEST_DATABASE_URL",
  "DIRECT_URL",
  "S3_ENDPOINT",
  "SUPABASE_URL",
  "SMTP_HOST",
  "MAILPIT_URL",
  "CLAMAV_HOST",
  "APP_URL",
  "GAMES_ORIGIN",
  "E2E_BASE_URL",
] as const;

export function isLocalHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h.endsWith(".localhost") || h === "::1" || /^127(?:\.\d{1,3}){3}$/.test(h);
}

/** Değerdeki sunucu adı: URL ise host, değilse (SMTP_HOST gibi) kendisi. Okunamazsa null. */
export function hostOf(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) {
    try {
      return new URL(v).hostname || null;
    } catch {
      return null;
    }
  }
  return v.split(/[:/]/)[0] || null;
}

export interface RemoteTarget {
  key: string;
  host: string;
}

/** Yerel olmayan bağlantı adresleri. Okunamayan dolu bir değer de yerel sayılmaz. */
export function nonLocalTargets(env: Record<string, string | undefined>): RemoteTarget[] {
  const found: RemoteTarget[] = [];
  for (const key of GUARDED_KEYS) {
    const value = env[key];
    if (!value || !value.trim()) continue;
    const host = hostOf(value);
    if (!host) found.push({ key, host: "(okunamadı)" });
    else if (!isLocalHost(host)) found.push({ key, host });
  }
  return found;
}

/** `next start` (production) sırasında Next.js'in yüklediği ortam dosyaları, öncelik sırasıyla birleşik. */
export function nextProductionEnv(dir: string): Record<string, string> {
  const merged: Record<string, string> = {};
  // Önce düşük öncelikli dosya; sonrakiler üzerine yazar. Süreç ortamı (process.env) hepsinden önceliklidir.
  for (const name of [".env", ".env.production", ".env.local", ".env.production.local"]) {
    const path = join(dir, name);
    if (existsSync(path)) Object.assign(merged, parse(readFileSync(path)));
  }
  return merged;
}

/** Yerel olmayan adres varsa testleri başlatmadan durdurur. */
export function assertLocalOnly(env: Record<string, string | undefined>, where: string): void {
  const remote = nonLocalTargets(env);
  if (remote.length === 0) return;
  const list = remote.map((r) => `  - ${r.key}: ${r.host}`).join("\n");
  throw new Error(
    `${where}: testler yalnızca yerel servislere bağlanır, ama şu adresler yerel değil:\n${list}\n` +
      "Canlı veritabanına, depoya ya da e-posta sunucusuna yazılmasın diye testler başlamadı. " +
      "Canlı ayarlar .env.canli'de durmalı (Next.js o dosyayı yüklemez); kabuğa yüklediyseniz yeni bir terminal açın.",
  );
}
