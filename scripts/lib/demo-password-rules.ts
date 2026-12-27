// npm run demo:password kuralları (saf fonksiyonlar, birim testli).

import { DEFAULT_DEMO_PASSWORD } from "../../prisma/seed-guard";
import { newPasswordField } from "../../src/modules/auth/password.schema";

/**
 * Yeni demo şifresi kabul edilemiyorsa nedeni; uygunsa null.
 * Uygulamanın şifre kuralı (en az 10 karakter, harf ve rakam), README'deki varsayılan şifre reddi ve ortam
 * dosyasına güvenle yazılabilmesi için boşluk ve tırnak / ters bölü / $ / ` yasağı.
 */
export function demoPasswordProblem(password: string): string | null {
  const checked = newPasswordField.safeParse(password);
  if (!checked.success) return checked.error.issues.map((i) => i.message).join(" ");
  if (password.trim().toLowerCase() === DEFAULT_DEMO_PASSWORD.toLowerCase()) {
    return "README'deki varsayılan şifre kullanılamaz; herkes bilir.";
  }
  if (/[\s'"\\$`]/.test(password)) {
    return "Şifrede boşluk ve ' \" \\ $ ` karakterleri kullanılamaz (ortam dosyasına güvenle yazılabilsin).";
  }
  return null;
}

/**
 * Ortam dosyasında bir değişkeni günceller; yoksa sona ekler. Değer tek tırnakla yazılır: hem dotenv hem de
 * `set -a; . ./.env.canli` ile okuyan kabuk onu olduğu gibi alır ($ ya da \ yorumlanmaz).
 * Dosyanın diğer satırlarına ve satır sonu biçimine dokunulmaz.
 */
export function setEnvValue(content: string, key: string, value: string): string {
  if (/[\s'"\\$`]/.test(value)) throw new Error("Değer ortam dosyasına güvenle yazılamaz.");
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const line = `${key}='${value}'`;
  const pattern = new RegExp(`^(?:export[ \\t]+)?${key}[ \\t]*=[^\\r\\n]*`, "m");
  if (pattern.test(content)) return content.replace(pattern, () => line);
  const base = content === "" || content.endsWith("\n") ? content : content + eol;
  return `${base}${line}${eol}`;
}
