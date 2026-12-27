// İlk sistem yöneticisini oluşturur:  npm run admin:create
//
// E-postayı, adı ve şifreyi terminalde sorar; şifre yazılırken ekranda görünmez ve hiçbir yere yazılmaz.
// Hesap doğrulanmış olarak açılır (e-posta beklemez); örnek veri ya da demo hesap eklemez.
// Canlı veritabanı için ortam dosyasıyla:  npm run admin:create -- --env .env.canli
// Adres zaten kayıtlıysa hiçbir şey değiştirmeden durur.

import { config } from "dotenv";
import { createInterface } from "node:readline/promises";
import { z } from "zod";
import { askHidden } from "./lib/ask-hidden";

const envIndex = process.argv.indexOf("--env");
config({ path: envIndex > -1 ? process.argv[envIndex + 1] : ".env", quiet: true });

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
