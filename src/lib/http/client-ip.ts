// İstemcinin IP adresi (giriş denemesi sınırı, şifre sıfırlama kaydı, halk oyu).
//
// X-Forwarded-For başlığını istemci de gönderebilir; vekil sunucu (Vercel, Nginx) gerçek adresi listenin
// SONUNA ekler. Bu yüzden ilk değer değil, en sağdaki değer alınır: istemcinin uydurduğu adresler solda
// kalır ve hız sınırı her denemede farklı adres yazılarak atlatılamaz. Tek bir güvenilir vekil varsayılır
// (birden çok vekil zincirinde vekil sunucu başlığı kendisi yazmalı ve dışarıdan geleni silmelidir).
// Hız sınırı katmanı (proxy.ts, request-limit.ts) aynı kuralı kullanır.

// Vercel'de (VERCEL=1) X-Forwarded-For'u Vercel'in kendisi yazar (dışarıdan geleni silip üzerine yazar);
// gerçek adres ayrıca X-Vercel-Forwarded-For'dadır ve önce o okunur. Vercel dışında bu başlık istemci tarafından
// uydurulabileceği için hiç okunmaz.
export function getClientIp(headers: Pick<Headers, "get">, env: Record<string, string | undefined> = process.env): string | null {
  if (env.VERCEL) {
    const vercel = headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
    if (vercel) return vercel;
  }
  const forwarded = headers.get("x-forwarded-for");
  const last = forwarded
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .at(-1);
  if (last) return last;
  const real = headers.get("x-real-ip")?.trim();
  return real ? real : null;
}
