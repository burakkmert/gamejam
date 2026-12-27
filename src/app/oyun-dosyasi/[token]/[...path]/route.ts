// HTML5 oyun dosyaları. Yalnızca ayrı oyun adresinden (GAMES_ORIGIN) sunulur; uygulamanın kendi
// adresinden istenirse 404 döner. Oraya çerez gitmez; erişim, ana uygulamanın ürettiği süreli
// imzalı token ile kontrol edilir. Dosyalar çalıştırılmaz, olduğu gibi gönderilir (kabul testi 23).

import { getGameObjectStream } from "@/lib/storage/s3";
import { gameFileHeaders, isSafeEntryName } from "@/modules/games/html5";
import { appOrigin, gamesOrigin, hasSeparateGamesOrigin } from "@/modules/games/origin";
import { findVersionForServing } from "@/modules/games/service";
import { gameTokenSecret, verifyGameToken } from "@/modules/games/token";

const notFound = () =>
  new Response("Bulunamadı", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function GET(request: Request, context: RouteContext<"/oyun-dosyasi/[token]/[...path]">) {
  if (!hasSeparateGamesOrigin()) return notFound();
  if (request.headers.get("host") !== new URL(gamesOrigin()).host) return notFound();

  const { token, path } = await context.params;
  const check = verifyGameToken(gameTokenSecret(), token);
  if (!check.ok) {
    return new Response(check.reason === "expired" ? "Bağlantının süresi doldu; sayfayı yenileyin." : "Geçersiz bağlantı", {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  const relative = path.join("/");
  if (!isSafeEntryName(relative)) return notFound();
  const version = await findVersionForServing(check.versionId);
  if (!version || version.kind !== "HTML5" || !version.storagePrefix) return notFound();

  // Dosya akış olarak gönderilir: Vercel'in 4,5 MB yanıt sınırı akışlı yanıtlara uygulanmaz (büyük .wasm, ses).
  const object = await getGameObjectStream(`${version.storagePrefix}/${relative}`);
  if (!object) return notFound();
  const headers = new Headers(gameFileHeaders(relative, appOrigin()));
  if (object.size !== null) headers.set("Content-Length", String(object.size));
  return new Response(object.body, { headers });
}
