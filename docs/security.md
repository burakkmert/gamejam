# Güvenlik

Bu belge uygulamanın genel güvenlik önlemlerini özetler. Modüle özel ayrıntılar ilgili belgelerdedir:
kimlik doğrulama `auth.md`, dosya yükleme `file-security.md`, oyunların yalıtımı `games.md`, yetkiler `permission-matrix.md`.

## Her istekte uygulananlar (`src/proxy.ts`)

Next.js'in kendi dosyaları (`/_next/…`) ve herkese açık statik dosyalar dışındaki bütün istekler proxy'den geçer:

1. **Genel istek sınırı** (`src/lib/request-limit.ts`), aynı IP adresi için dakika başına:

   | Tür | Nasıl ayrılır | Sınır |
   | --- | --- | --- |
   | Sayfa açılışı | `GET`, `Sec-Fetch-Mode: navigate` ya da başlıksız (betik, bot) | 240 |
   | Sayfa içi gezinme ve önceden yükleme | `GET`, tarayıcının arka plan isteği | 2000 |
   | API okuma | `GET /api/…` | 300 |
   | Yazma | `POST`, `PUT`, `PATCH`, `DELETE` (server action'lar dâhil) | 60 |

   Sınır aşılınca `429 Too Many Requests` ve `Retry-After` döner. Bir sayfa açıldığında tarayıcı sayfadaki
   bağlantıları önceden yüklemek için 15–30 ek istek gönderir; bu yüzden önceden yükleme ayrı ve geniş bir
   sınırla sayılır. Ölçüm: organizatör hesabıyla 9 sayfalık bir gezintide 21 sayfa açılışı ve 270 arka plan
   isteği oldu; hiçbiri sınıra takılmadı.

   Sayaçlar sunucu belleğindedir (hızlı, veritabanına yük bindirmez). Birden fazla sunucu çalışırsa her biri
   kendi sayacını tutar. Hassas işlemler ayrıca **veritabanı tabanlı, sunucular arası ortak** sınırla korunur
   (`src/lib/rate-limit.ts`): giriş denemeleri ve hesap kilitleme (`auth.md`), halk oylaması (kullanıcı ve IP
   başına), galeri yükleme, yorum ve şikâyet. Eski sayaç kayıtları zamanlanmış işte (`/api/cron/jobs`) silinir.

   IP adresi canlıda (Vercel) Vercel'in yazdığı `X-Vercel-Forwarded-For` başlığından okunur. Başka kurulumlarda
   ters vekilin (reverse proxy) eklediği `X-Forwarded-For` zincirinin **en sağındaki** değeridir; istemcinin
   kendi yazdığı sahte değerler solda kalır. Uygulama doğrudan internete açılırsa (vekilsiz) bu başlık
   istemciden gelir; bu yüzden bir vekil (Vercel, Nginx vb.) arkasında çalıştırılmalıdır.

2. **Korumalı sayfalar:** `/panel`, `/yonetim`, `/sifre-degistir` için oturum çerezi yoksa giriş sayfasına
   yönlendirilir. Çerezin geçerliliği ve yetki her sayfada veritabanından ayrıca doğrulanır.

3. **Güvenlik başlıkları** (`src/lib/security-headers.ts`):

   | Başlık | Değer ve amaç |
   | --- | --- |
   | `Content-Security-Policy` | Aşağıda. |
   | `Strict-Transport-Security` | `max-age=63072000; includeSubDomains`; yalnızca `APP_URL` https ise. Tarayıcı 2 yıl boyunca siteye yalnızca https ile gelir. |
   | `X-Frame-Options: DENY` ve CSP `frame-ancestors 'none'` | Sayfalar başka sitelerde çerçeveye gömülemez (tıklama tuzağı). |
   | `X-Content-Type-Options: nosniff` | Tarayıcı dosya türünü tahmin etmez. |
   | `Referrer-Policy: strict-origin-when-cross-origin` | Dış sitelere tam adres (ve içindeki tokenlar) gönderilmez. |
   | `Permissions-Policy` | Kamera, mikrofon, konum, ödeme ve USB kapalı. |
   | `Cross-Origin-Opener-Policy: same-origin` | Başka sitelerden açılan pencereler bu sayfaya erişemez. |

   `X-Powered-By` başlığı kapalıdır (`next.config.ts`). Başlıklar derleme sırasında değil her istekte
   üretilir; canlı ortamın adresi (`APP_URL`, `GAMES_ORIGIN`) değişse de doğru kalır.

### İçerik Güvenliği Politikası (CSP)

```
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob: <S3 kökeni>; font-src 'self'; media-src 'self' blob: <S3 kökeni>; connect-src 'self';
frame-src <GAMES_ORIGIN> https://www.youtube-nocookie.com; worker-src 'self' blob:; manifest-src 'self';
object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests
```

- Betik, stil, yazı tipi ve bağlantılar yalnızca uygulamanın kendi adresinden yüklenir; dış CDN yoktur.
- Yüklenen görseller (galeri, kapak, fotoğraf) tarayıcıya 5 dakikalık imzalı adreslerle doğrudan dosya
  deposundan gelir. Bu yüzden `S3_ENDPOINT` adresinin yalnızca kökeni (şema, alan adı, port) img-src ve
  media-src'ye eklenir. Betik ve bağlantı izni verilmez.
- Çerçeve olarak yalnızca ayrı oyun kökeni (HTML5 oyunlar) ve tanıtım videoları açılabilir.
- `script-src 'unsafe-inline'`: Next.js sayfa başlatma verisini ve tema betiğini satır içi yazar. Nonce
  kullanmak her sayfayı istek başına çizmeyi gerektirir ve önbelleğe alınmış sayfaları devre dışı bırakır.
  Bu bilinçli bir ödünleşimdir. XSS'e karşı asıl koruma: kullanıcı içeriği React tarafından kaçışlanır,
  ham HTML basılmaz (`dangerouslySetInnerHTML` yalnızca sabit tema betiğinde ve sunucuda üretilen
  yoklama QR kodu SVG'sinde; ikisi de kullanıcı girdisi içermez), dış kaynaktan betik
  yüklenemez, `object-src 'none'` ve `base-uri 'self'`.
- Geliştirme sunucusunda (`npm run dev`) React'in hata ayıklama araçları için `'unsafe-eval'` ve canlı
  yenileme bağlantısı (`ws:`) eklenir; canlı ortamda bulunmaz.
- Doğrulama: anasayfa, arşiv, oyunlar, etkinlik, galeri, canlı duvar, panel, bütçe ve istatistik sayfaları
  hem üretim derlemesinde hem geliştirme sunucusunda tarayıcıda açıldı; hiçbir CSP ihlali oluşmadı. Oyun
  kökeninden çerçeve açılabildi, izin verilmeyen bir siteden açılamadı.

HTML5 oyun dosyaları bu başlıkları almaz; ayrı kökenden, `sandbox` içeren kendi CSP'siyle sunulur (`games.md`).

## Sürekli entegrasyon (CI)

`.github/workflows/ci.yml` içindeki `security` işi her gönderimde çalışır:

- `npm audit --omit=dev --audit-level=high`: üretim bağımlılıklarında yüksek ya da kritik açık varsa CI kırmızı olur.
- **gitleaks**: bütün git geçmişinde sızmış anahtar, token ya da parola arar. Yerel geliştirme örnek
  değerleri ("change-me" gibi) `.gitleaks.toml` ile izinlidir; canlı ortam değerleri depoya girmez.

`.github/dependabot.yml`, npm paketleri için haftalık, GitHub Actions için aylık güncelleme PR'ı açar.
Küçük güncellemeler tek PR'da toplanır. Büyük sürüm atlamaları (Prisma 8 dâhil) otomatik önerilmez;
ayrıca denenip elle yapılır. Güvenlik açığı düzeltmeleri bu kuraldan bağımsız olarak PR açar.

## Bilinen sınırlar

- Genel istek sınırı sunucu başına tutulur; çok sunuculu kurulumda toplam sınır sunucu sayısıyla çarpılır.
  Hassas işlemlerin sınırı veritabanında olduğu için bundan etkilenmez.
- Dağıtık (çok IP'den) saldırılara karşı uygulama katmanı sınırı yetmez; canlı ortamda barındırma
  sağlayıcısının DDoS korumasından yararlanılır.
