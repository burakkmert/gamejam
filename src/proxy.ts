// Her isteğin ön kontrolü:
// 1. Genel istek sınırı: aynı IP'den dakikada çok fazla istek gelirse 429 (lib/request-limit.ts).
// 2. Korumalı sayfalar: yalnızca oturum çerezinin VAR olup olmadığına bakılır; geçerli olup olmadığı
//    sayfada (requireUser) veritabanından doğrulanır. Çerezi olmayan ziyaretçi giriş sayfasına gider.
// 3. Güvenlik başlıkları (CSP, HSTS, çerçeveye gömme yasağı…) her yanıta eklenir (lib/security-headers.ts).
// Oyun dosyaları (/oyun-dosyasi) kendi kum havuzu başlıklarıyla sunulur; burada yalnızca sınırdan geçer.

import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/constants";
import { clientIp, createRequestLimiter, REQUEST_LIMITS, requestKind } from "@/lib/request-limit";
import { securityHeaders, storageOriginFrom, uploadOriginFrom } from "@/lib/security-headers";
import { appUrl } from "@/lib/app-url";
import { gamesOrigin, isGamesHost } from "@/modules/games/origin";

const PROTECTED = [/^\/panel(\/|$)/, /^\/sifre-degistir$/, /^\/eposta-bekleniyor$/, /^\/yonetim(\/|$)/];
const limiter = createRequestLimiter();

function headersFor(): Record<string, string> {
  return securityHeaders({
    gamesOrigin: gamesOrigin(),
    storageOrigin: storageOriginFrom(process.env.S3_ENDPOINT),
    uploadOrigin: uploadOriginFrom(process.env),
    https: appUrl().startsWith("https://"),
    dev: process.env.NODE_ENV === "development",
  });
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const kind = requestKind(request.method, pathname, request.headers);
  const verdict = limiter.check(`${kind}:${clientIp(request.headers)}`, REQUEST_LIMITS[kind]);
  if (!verdict.ok) {
    return new NextResponse("Çok fazla istek gönderildi. Lütfen biraz bekleyip tekrar deneyin.", {
      status: 429,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Retry-After": String(verdict.retryAfter),
        "Cache-Control": "no-store",
        "X-RateLimit-Scope": kind,
      },
    });
  }

  if (pathname.startsWith("/oyun-dosyasi/")) return NextResponse.next();

  // Oyun adresinde (GAMES_ORIGIN) yalnızca oyun dosyaları sunulur: ana sitenin sayfaları, formları (server
  // action), API'si ve oturumu oradan kullanılamaz. Çerez zaten gitmez (ayrı alan adı); ayrıca her şey 404.
  if (isGamesHost(request.headers.get("host"))) {
    return new NextResponse("Bulunamadı", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
    });
  }

  const response =
    PROTECTED.some((re) => re.test(pathname)) && !request.cookies.has(SESSION_COOKIE)
      ? NextResponse.redirect(new URL("/giris", request.url))
      : NextResponse.next();
  for (const [name, value] of Object.entries(headersFor())) response.headers.set(name, value);
  return response;
}

export const config = {
  // Next.js'in kendi dosyaları ve herkese açık statik dosyalar hariç bütün istekler.
  matcher: ["/((?!_next/|brand/|room/|favicon.ico|icon|apple-icon|robots.txt|sitemap.xml).*)"],
};
