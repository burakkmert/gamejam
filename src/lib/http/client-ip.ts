// İstemcinin IP adresi (giriş denemesi sınırı, şifre sıfırlama kaydı, halk oyu).
//
// X-Forwarded-For başlığını istemci de gönderebilir; vekil sunucu (Vercel, Nginx) gerçek adresi listenin
// SONUNA ekler. Bu yüzden ilk değer değil, en sağdaki değer alınır: istemcinin uydurduğu adresler solda
// kalır ve hız sınırı her denemede farklı adres yazılarak atlatılamaz. Tek bir güvenilir vekil varsayılır
// (birden çok vekil zincirinde vekil sunucu başlığı kendisi yazmalı ve dışarıdan geleni silmelidir).
// Hız sınırı katmanı (proxy.ts, request-limit.ts) aynı kuralı kullanır.

export function getClientIp(headers: Pick<Headers, "get">): string | null {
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
