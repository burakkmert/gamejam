// Rastgele token üretimi ve özetleme.
// Token'ın kendisi yalnızca kullanıcıya (çerez ya da e-posta bağlantısı) verilir;
// veritabanında her zaman SHA-256 özeti saklanır.

import { createHash, randomBytes } from "node:crypto";

/** 32 bayt (256 bit) kriptografik olarak güvenli rastgele değer, URL'de güvenli biçimde. */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
