// Arka plan işlerinin nerede çalıştığı.
//
// Varsayılan: form işlemi cevabı döndükten hemen sonra (Next.js `after()`) e-posta kuyruğunu işler ve
// GitHub özetlerini yeniler; zamanlanmış iş (/api/cron/jobs) kalanları toplar.
//
// BACKGROUND_JOBS="cron": Cloud Run gibi, cevaptan sonra işlemci vermeyen ortamlarda `after()` işleri yarıda kalır.
// Bu durumda cevaptan sonra hiçbir şey yapılmaz; e-postalar kuyrukta bekler, GitHub yenilemesi de
// dakikada bir çağrılan /api/cron/jobs ile yapılır.

export type BackgroundMode = "after" | "cron";

export function backgroundMode(value: string | undefined = process.env.BACKGROUND_JOBS): BackgroundMode {
  return value?.trim().toLowerCase() === "cron" ? "cron" : "after";
}
