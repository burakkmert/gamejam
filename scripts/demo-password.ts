// Örnek verideki demo hesapların şifresini değiştirir:  npm run demo:password -- --env .env.canli
//
// - Yeni şifreyi terminalde gizli olarak iki kez sorar; şifre ekrana, loga ve denetim kaydına yazılmaz.
// - Yalnızca örnek verinin (npm run db:seed) açtığı hesaplara dokunur: prisma/seed-accounts.ts'teki adresler.
//   Gerçek yönetici hesabı ve başka hiçbir hesap değişmez.
// - Bu hesapların açık oturumlarını kapatır. "İlk girişte şifre değiştirme" zorunluluğu (yeni@) olduğu gibi kalır.
// - --env ile verilen dosyadaki DEMO_PASSWORD'ü de günceller (değer dosyada kalır, ekrana basılmaz).

import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { config, parse } from "dotenv";
import { askHidden } from "./lib/ask-hidden";
import { changeDemoPasswords, findSeedAccounts } from "./lib/demo-password-apply";
import { demoPasswordProblem, setEnvValue } from "./lib/demo-password-rules";

const envIndex = process.argv.indexOf("--env");
const envFile = envIndex > -1 ? process.argv[envIndex + 1] : null;
if (envIndex > -1 && !envFile) {
  console.error("--env için dosya adı verin (ör. --env .env.canli).");
  process.exit(1);
}
config({ path: envFile ?? ".env", quiet: true });

function databaseHost(): string {
  try {
    return new URL(process.env.DATABASE_URL ?? "").hostname || "(bilinmiyor)";
  } catch {
    return "(okunamadı)";
  }
}

async function main() {
  if (!process.stdin.isTTY) throw new Error("Komutu etkileşimli bir terminalde çalıştırın (şifre gizli okunur, dosyadan ya da borudan okunmaz).");
  const { hashPassword } = await import("../src/lib/auth/password");
  const { prisma } = await import("../src/lib/db");

  const accounts = await findSeedAccounts(prisma);
  console.log(`Veritabanı: ${databaseHost()}`);
  console.log(`Şifresi değişecek örnek veri hesabı: ${accounts.length} (yalnızca prisma/seed-accounts.ts'teki adresler).`);
  if (accounts.length === 0) throw new Error("Bu veritabanında örnek veri hesabı yok; hiçbir şey değiştirilmedi.");

  const password = await askHidden("Yeni demo şifresi (görünmez): ");
  const problem = demoPasswordProblem(password);
  if (problem) throw new Error(problem);
  if ((await askHidden("Yeni demo şifresi (tekrar): ")) !== password) throw new Error("Şifreler eşleşmiyor.");

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(`${accounts.length} hesabın şifresi değişecek ve oturumları kapanacak. Onaylıyorsanız "evet" yazın: `)).trim();
  rl.close();
  if (answer.toLocaleLowerCase("tr") !== "evet") throw new Error("Onaylanmadı; hiçbir şey değiştirilmedi.");

  const { changed, sessions } = await changeDemoPasswords(prisma, await hashPassword(password));
  console.log(`${changed} hesabın şifresi değişti, ${sessions} açık oturum kapatıldı.`);

  if (envFile) {
    const content = readFileSync(envFile, "utf8");
    const updated = setEnvValue(content, "DEMO_PASSWORD", password);
    writeFileSync(envFile, updated);
    if (parse(readFileSync(envFile)).DEMO_PASSWORD !== password) {
      throw new Error(`${envFile} dosyasındaki DEMO_PASSWORD doğrulanamadı; şifre veritabanında değişti, dosyayı elle düzeltin.`);
    }
    console.log(`${envFile} dosyasındaki DEMO_PASSWORD güncellendi.`);
  } else {
    console.log("Ortam dosyası verilmedi (--env); DEMO_PASSWORD hiçbir dosyada güncellenmedi.");
  }
  await prisma.$disconnect();
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
