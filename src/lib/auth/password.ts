// Şifre özeti: argon2id. Ayarlar OWASP Password Storage Cheat Sheet'teki
// en düşük önerilen değerlerdir (19 MiB bellek, 2 tur, 1 iş parçacığı).
// Şifrenin kendisi hiçbir yerde saklanmaz ve loglanmaz.

import { hash, verify } from "@node-rs/argon2";

const ARGON2_OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

/** Özet bozuksa ya da şifre yanlışsa false döner, hata fırlatmaz. */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}
