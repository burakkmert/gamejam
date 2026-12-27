// İlk sistem yöneticisini oluşturur:  npm run admin:create
//
// E-postayı, adı ve şifreyi terminalde sorar; şifre yazılırken ekranda görünmez ve hiçbir yere yazılmaz.
// Hesap doğrulanmış olarak açılır (e-posta beklemez); örnek veri ya da demo hesap eklemez.
// Canlı veritabanı için ortam dosyasıyla:  npm run admin:create -- --env .env.production.local
// Adres zaten kayıtlıysa hiçbir şey değiştirmeden durur.

import { config } from "dotenv";
import { createInterface } from "node:readline/promises";
import { z } from "zod";

const envIndex = process.argv.indexOf("--env");
config({ path: envIndex > -1 ? process.argv[envIndex + 1] : ".env", quiet: true });

/** Gizli girdi: yazılan karakterler ekrana basılmaz. */
function askHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      reject(new Error("Şifre gizli okunabilmesi için komutu etkileşimli bir terminalde çalıştırın."));
      return;
    }
    process.stdout.write(question);
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n" || ch === "\u0004") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u0003") {
          stdin.setRawMode(false);
          process.stdout.write("\n");
          process.exit(130);
        }
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else if (ch >= " ") value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  if (!process.stdin.isTTY) throw new Error("Komutu etkileşimli bir terminalde çalıştırın (şifre gizli okunur, dosyadan ya da borudan okunmaz).");
  const { newPasswordField } = await import("../src/modules/auth/password.schema");
  const { hashPassword } = await import("../src/lib/auth/password");
  const { prisma } = await import("../src/lib/db");

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const email = (await rl.question("Yönetici e-postası: ")).trim().toLowerCase();
  const name = (await rl.question("Ad soyad: ")).trim();
  rl.close();

  if (!z.email().safeParse(email).success) throw new Error("Geçerli bir e-posta adresi girin.");
  if (name.length < 3 || name.length > 100) throw new Error("Ad soyad 3–100 karakter olmalı.");

  const password = await askHidden("Şifre (görünmez): ");
  const checked = newPasswordField.safeParse(password);
  if (!checked.success) throw new Error(checked.error.issues.map((i) => i.message).join(" "));
  if ((await askHidden("Şifre (tekrar): ")) !== password) throw new Error("Şifreler eşleşmiyor.");

  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    throw new Error("Bu e-postayla zaten bir hesap var; hiçbir şey değiştirilmedi.");
  }
  const now = new Date();
  const user = await prisma.user.create({
    data: { email, name, passwordHash: await hashPassword(password), isSystemAdmin: true, emailVerifiedAt: now },
    select: { id: true },
  });
  await prisma.auditLog.create({
    data: { actorId: null, action: "user.admin_created_cli", entityType: "User", entityId: user.id },
  });
  console.log("Sistem yöneticisi oluşturuldu. Bu e-posta ve şifreyle giriş yapabilirsiniz.");
  await prisma.$disconnect();
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
