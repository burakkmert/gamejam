// Zamanlanmış işler. Canlı ortamda bir zamanlayıcı bu adrese istek atar (Cloud Run'da dakikada bir):
//   Authorization: Bearer <CRON_SECRET>
// - Süresi geçmiş hız sınırı sayaçlarını temizler.
// - Saklama süresi dolan kişisel veriyi siler (transkript, iletişim, eski e-postalar; docs/data-retention.md).
// - E-posta kuyruğundaki bekleyen ve başarısız e-postaları gönderir.
// - Onay süresi dolan davetleri EXPIRED yapar ve yerine sıradaki yedeği çağırır.
// - Açıklanma zamanı gelen jam temalarını katılımcılara e-postayla bildirir.
// - Zamanı gelen duyuruları yayınlar, hatırlatmaları gönderir, sertifika PDF kuyruğunu işler.
// - BACKGROUND_JOBS="cron" ise eksik ya da eskimiş GitHub özetlerini yeniler.
// İşlerin listesi ve tekrar çalışmaya karşı korunması: modules/jobs/scheduled.ts.

import { NextResponse } from "next/server";
import { appUrl } from "@/lib/app-url";
import { smtpMailer } from "@/lib/mail/smtp";
import { runScheduledJobs } from "@/modules/jobs/scheduled";

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: { code: "DISABLED", message: "CRON_SECRET tanımlı değil." } }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Yetkisiz." } }, { status: 401 });
  }
  return NextResponse.json(await runScheduledJobs(appUrl(), smtpMailer));
}
