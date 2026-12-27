# Güvenlik raporu

- **İlk denetim:** 23 Aralık 2026. Bulgular o tarihte düzeltildi (aşağıda).
- **Son çalıştırma:** 27 Aralık 2026, `main` @ `ca77767` (teslim öncesi). Otomatik testler, `npm audit`, git
  geçmişi taraması ve ölçümler bu commit'te yeniden çalıştırıldı. Ölçümler canlı yayında
  (https://gamejam-site.vercel.app, Vercel + Supabase) yapıldı; hız sınırı denemesi canlı veriye dokunmamak için
  aynı kodun yerel üretim derlemesinde yapıldı.
- **Kapsam:** web uygulaması, HTTP uçları, sunucu eylemleri, dosya yükleme ve sunma, HTML5 oyun yalıtımı,
  veritabanı kuralları, bağımlılıklar, depo, git geçmişi ve CI

Bu rapor platformun güvenlik denetimini özetler:
- nasıl denetlendi;
- denetimde neler bulunup düzeltildi;
- canlı ölçüm sonuçları;
- OWASP Top 10 (2021) eşlemesi.

Tehditlerin tek tek listesi [threat-model.md](threat-model.md), kontrollerin ayrıntısı
[security.md](security.md) belgesindedir.

## Özet

| Konu | Sonuç |
| --- | --- |
| Kritik ve yüksek açık (açık kalan) | **Yok** |
| Denetimde bulunup düzeltilen | 4 bulgu: 1 yüksek, 1 orta, 2 düşük (aşağıda) |
| Bağımlılık taraması (`npm audit --audit-level=high`) | **0 açık** (27 Aralık 2026) |
| Sızan anahtar taraması (gitleaks, bütün git geçmişi) | **Temiz** (CI `security` işi, `main` @ `ca77767`) |
| Canlı anahtarların git geçmişinde aranması | **Hiçbiri yok**: canlı ortamın 9 gizli değeri (veritabanı şifreleri, depo, Supabase, QR, oyun, zamanlayıcı anahtarları, demo şifresi) 89 commit'teki 970 dosya sürümünün hiçbirinde geçmiyor |
| Yetki ve erişim kabul testleri | KT-05, 06, 07, 11, 14, 16, 18, 19, 22, 23 **geçti** |
| Güvenlik başlıkları (canlı ölçüm) | Hepsi mevcut, HSTS dahil |
| Toplam otomatik test | 767 test, 0 başarısız, atlanan yok ([test-report.md](test-report.md)) |

## Denetim yöntemi

1. **Otomatik testler.** Her gönderimde CI'da çalışır.
   - **Birim testleri:** parola politikası, oturum değeri, IP çözümleme, hız sınırı sınıflandırması,
     CSP ve başlıklar, dosya imzası, zip denetimleri, yetki matrisi, CSV formül kaçışlama.
   - **Entegrasyon testleri:** gerçek PostgreSQL'de yetki ve kaynak sahipliği, değiştirilemez kayıtlar,
     yarış durumları, gizli tema, dosya tarama.
   - **Uçtan uca testler:** gerçek tarayıcıda giriş, yetkisiz erişim, güvenlik başlıkları.
2. **Bağımlılık ve gizli anahtar taraması.**
   - `npm audit --audit-level=high` çalışır.
   - gitleaks bütün git geçmişini tarar (`.gitleaks.toml`).
   - Dependabot güvenlik güncellemelerini önerir.
3. **Kod incelemesi.** Şu yollar tek tek okundu:
   - kimlik doğrulama, oturum, yetki;
   - dosya yükleme ve indirme;
   - satır kilidi kullanan işlemler;
   - istemci IP'sinin alındığı her yer;
   - CSP kaynakları.
4. **Canlı ölçüm.** Üretim derlemesi (`npm run build && npm run start`) çalıştırıldı ve uçlara doğrudan
   istek atıldı. Sonuçlar aşağıda.

## Bulunan ve düzeltilen bulgular

Bu bulgular depo geçmişinin bugünkü başlangıcından önce düzeltildi. Geçmiş tek bir başlangıç commit'inde
(`583e6e6`, "Başlangıç sürümü") toplandığı için düzeltmelerin eski commit kimlikleri artık depoda yok;
düzeltmelerin hepsi o commit'in içinde. Doğrulama sütunundaki testler bugün de çalışıyor ve geçiyor.

| # | Önem | Bulgu | Etkisi | Düzeltme | Doğrulama |
| --- | --- | --- | --- | --- | --- |
| B1 | **Yüksek** | İstemci IP'si `X-Forwarded-For` başlığının **ilk** değerinden alınıyordu. Bu değeri istemci kendisi yazabilir. | Her denemede farklı sahte adres yazılarak IP başına giriş denemesi sınırı (çok hesaba parola denemesi) ve halk oyu IP sınırı atlatılabiliyordu. E-posta başına sınır çalışmaya devam ediyordu. | Vekil sunucunun eklediği **en sağdaki** değer kullanılır. Hız sınırı katmanı da aynı kuralı izler. | `unit/login.test.ts`; canlı ölçüm (aşağıda): 65 istek, her biri farklı sahte adresle, 60'tan sonra 429 |
| B2 | **Orta** | Oyun sürümü yüklenirken kilit tutan işlem, süre kontrolü için havuzdan **ikinci** bir veritabanı bağlantısı bekliyordu. | Jam bitimine yakın çok takım aynı anda yükleyince bağlantı havuzu tükeniyor, işlemler 5 sn'de zaman aşımına düşüyordu. Bu bir hizmet engelleme durumu. | Süre kontrolü işlemin kendi bağlantısıyla yapılır. Bütün transaction'lar aynı hata için tarandı, başka örnek yok. | `integration/perf`: 10 takım × 5 sürüm aynı anda, 0,3 sn, numaralar çakışmıyor |
| B3 | Düşük | Prisma CLI'nin bağımlılığı `mysql2` 3.24.4'te SQL enjeksiyonu açığı var ([GHSA-f763-mv98-7rv9](https://github.com/advisories/GHSA-f763-mv98-7rv9)). | Sömürülemezdi: uygulama PostgreSQL kullanır, `mysql2` çalışma anında hiç yüklenmez. Yalnızca tarama uyarısıydı. | Prisma 7.10.1'de kalınarak `overrides` ile 3.27.0'a sabitlendi. | `npm audit`: 0 açık |
| B4 | Düşük | CSP `img-src 'self'` idi. Galeri ve arşiv fotoğrafları depodan imzalı bağlantıyla geldiği için tarayıcı onları engelliyordu. | Güvenlik açığı değil, işlev hatası. Yanlış düzeltme (`img-src *`) açık doğururdu. | Yalnızca `S3_ENDPOINT` kökeni img-src ve media-src'ye eklenir. Betik ve bağlantı izni verilmez. | `unit/security.test.ts`, uçtan uca konsol hatası testi |

Daha önceki geliştirme sırasında düzeltilenler:
- Genel istek sınırı, Next.js'in sayfa önyüklemelerini yanlış sınıflandırıp normal gezinmeyi engelliyordu.
  Artık tarayıcının `Sec-Fetch-Mode` başlığına bakılır.
- Dependabot büyük sürüm yükseltmeleri öneriyordu. Artık yalnızca küçük güncellemeleri önerir; büyük sürümler elle ve testle yükseltilir.

## 1.1.0 ile gelen güvenlik değişiklikleri

- **Yükleme ucu** (`POST /api/yukleme`, ilerleme çubuğu için): formun kendi sunucu eylemini çağırır; oturum,
  izin, kota, dosya denetimi ve hız sınırı aynıdır. Ayrıca `Origin` başlığı `APP_URL` ile karşılaştırılır,
  başka kökenden gelen istek 403 alır (`integration/upload-route.test.ts`, uçtan uca `yukleme.spec.ts`).
- **Kritik işlem onayı:** geri dönüşsüz düğmeler önce onay penceresi açar. Sunucudaki yetki ve doğrulama
  değişmedi; pencere yalnızca yanlış tıklamaya karşıdır.
- **Örnek veri koruması:** yerel olmayan bir veritabanına README'deki bilinen şifreyle demo hesap yazılmaz
  (`prisma/seed-guard.ts`, `unit/deploy.test.ts`). Böylece canlıda herkesin bildiği şifreyle açılan hesap olmaz.
- **Demo adresleri:** canlıda (`APP_URL` https) `gamejam.local` adreslerine e-posta gönderilmez.

## Canlı ölçüm sonuçları

Ortam: canlı yayın, https://gamejam-site.vercel.app (Vercel `fra1`, Supabase), 27 Aralık 2026, `ca77767`.
Yalnızca okuma istekleri ve sunucunun reddettiği yazma istekleri gönderildi; canlı veri değişmedi.

### Güvenlik başlıkları (`GET /`)

| Başlık | Değer | Ne sağlar |
| --- | --- | --- |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: <depo>; font-src 'self'; media-src 'self' blob: <depo>; connect-src 'self' <yükleme kökeni>; frame-src https://gamejam-oyun.vercel.app https://www.youtube-nocookie.com; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests` | Dış betik, eklenti ve başka sitelere form gönderimi yasak. Sayfa başka sitede çerçevelenemez. Bağlantı yalnızca Supabase yükleme kökenine açık. |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` | Tarayıcı siteye yalnızca HTTPS ile gider. `http://` adresi 308 ile `https://`'e yönlenir. |
| `X-Frame-Options` | `DENY` | Tıklama hırsızlığına karşı (eski tarayıcılar) |
| `X-Content-Type-Options` | `nosniff` | Dosya türü tahmini yapılmaz |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Adres çubuğundaki ayrıntı başka siteye gitmez |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), fullscreen=(self)` | Kullanılmayan tarayıcı yetkileri kapalı |
| `Cross-Origin-Opener-Policy` | `same-origin` | Başka sekmeden pencereye erişilemez |
| `X-Powered-By` | gönderilmiyor | Uygulama teknolojisi ilan edilmez (`Server: Vercel` barındırmanın başlığıdır) |

`Cache-Control`: canlıda Vercel bütün sayfalara `public, max-age=0, must-revalidate` yazar (ölçülen: `/`, `/giris`,
`/arsiv`, `/etkinlik/jam-2026-guz`). Yerel `next start`'ta oturuma göre değişen sayfalar `private, no-cache, no-store`
alır. `max-age=0` ile ara sunucu yanıtı her istekte yeniden doğrulamak zorundadır ve Vercel'in CDN'i bu yanıtları
saklamaz; yine de "public" değeri kişiye özel sayfalar için doğru değildir (aşağıda "Kalan riskler").

### Kimlik ve yetki (oturumsuz)

| İstek | Yanıt | Beklenen |
| --- | --- | --- |
| `GET /panel`, `/yonetim`, `/yonetim/kullanicilar`, `/yonetim/etkinlikler/jam-2026-guz/basvurular` | 307 → `/giris` | ✔ |
| `GET /etkinlik/jam-2026-guz/hakedis` | 200, gövdede yalnızca menü ve `/giris`'e yönlendirme (akışlı sayfa); hakediş verisi yok | ✔ |
| `GET /api/etkinlik/jam-2026-guz/hakedisler/{id}` | 401 `UNAUTHORIZED` | ✔ |
| `GET /api/etkinlik/jam-2026-guz/tema` | 401 `UNAUTHORIZED` | ✔ |
| `GET /api/dosyalar/{id}` (var olmayan ya da yetkisiz) | 404 `NOT_FOUND` | ✔ (varlık sızmaz) |
| `POST /api/cron/jobs` (anahtarsız) | 401 `UNAUTHORIZED` | ✔ |
| `GET /oyun-dosyasi/...` (uygulamanın kendi adresinden) | 404 | ✔ (oyunlar yalnızca ayrı kökende) |
| `GET /`, `/giris` (oyun adresinden, `gamejam-oyun.vercel.app`) | 404 | ✔ (oyun kökeninde uygulama sayfası yok) |
| `POST /api/yukleme`, `POST /api/yukleme/hazirla` (`Origin: https://evil.example.com`) | 403 | ✔ (başka kökenden yükleme yok) |

Oturumlu senaryolar (başka öğrencinin transkripti, başka eğitmenin hakedişi, başka etkinliğin yönetimi,
başka jürinin puanı) entegrasyon ve uçtan uca testlerde denenir ve 404 ya da red döner:
KT-06, KT-07, KT-14, KT-18.

### Hız sınırı

Canlı veriye ve canlının sayaçlarına dokunmamak için aynı kodun yerel üretim derlemesinde
(`next start`, `http://localhost:3100`) ölçüldü.

| Deneme | Sonuç |
| --- | --- |
| Aynı istemciden 65 yazma isteği; her birinde `X-Forwarded-For` başına farklı sahte adres, sonunda vekilin eklediği gerçek adres (`<sahte>, 203.0.113.77`) | 60 istek işlendi, sonraki 5 istek **429 Too Many Requests**; `Retry-After: 56` |

B1 düzeltmesinden önceki kod en soldaki (sahte) değeri aldığı için bu deneme sınıra takılmadan geçiyordu.
Canlıda (Vercel) istemci IP'si Vercel'in yazdığı `X-Vercel-Forwarded-For` başlığından okunur; istemcinin
yazdığı `X-Forwarded-For` değeri kullanılmaz. Bu genel sınır fonksiyon kopyası başına bellekte tutulur;
giriş, kayıt, şifre sıfırlama, oy, yükleme ve yorum sınırları veritabanındadır ve bütün kopyalarda ortaktır
([known-limitations.md](known-limitations.md)).

## OWASP Top 10 (2021) eşlemesi

| Risk | Durum | Kontrol | Test |
| --- | --- | --- | --- |
| A01 Erişim kontrolü | ✔ | Her istekte rol → izin ve kaynak sahipliği. Etkinlik bazlı rol. Yetkisiz kayda 404. Arşiv salt okunur. | KT-06, 07, 18; `unit/permissions.test.ts`; uçtan uca `yetki.spec.ts` |
| A02 Kriptografik hatalar | ✔ | Argon2id parola. 256 bit oturum değeri, veritabanında SHA-256 özeti. HMAC imzalı QR ve oyun bağlantısı. HSTS. Gizli anahtarlar yalnızca sunucuda. | `unit/password.test.ts`, `unit/session.test.ts`, KT-08 |
| A03 Enjeksiyon | ✔ | Prisma ile parametreli sorgular. Ham SQL yalnızca etiketli şablonla. React çıktı kaçışlama. CSV formül kaçışlama. Zod doğrulama. | Birim testleri, tip kontrolü |
| A04 Güvensiz tasarım | ✔ | Kota ve sıra için satır kilidi. Değiştirilemez kayıtlar veritabanı tetikleyicisiyle korunur. Gizli tema sunucu saatine bağlı. | KT-02, 11, 14, 16, 24; `integration/perf` |
| A05 Hatalı yapılandırma | ✔ | Güvenlik başlıkları. `X-Powered-By` kapalı. Ortam değişkenleri başlangıçta doğrulanır. Hata ayrıntısı kullanıcıya gösterilmez. Kovalar özel. | `unit/security.test.ts`, canlı ölçüm |
| A06 Bilinen açıklı bileşenler | ✔ | `npm audit` CI'da. Dependabot. B3 düzeltildi. | CI `security` işi |
| A07 Kimlik doğrulama hataları | ✔ | E-posta ve IP başına deneme sınırı (B1 düzeltildi). Tek kullanımlık süreli sıfırlama bağlantısı. Geçici şifre ilk girişte değişir. Şifre değişince diğer oturumlar kapanır. | KT-05, `unit/login.test.ts`, uçtan uca `giris.spec.ts` |
| A08 Yazılım ve veri bütünlüğü | ✔ | Kilitli bağımlılık dosyası (`npm ci`). Yüklenen dosyada içerik imzası ve özeti. Kesinleşen sürüm ve puan değiştirilemez. | KT-13, 14, 19 |
| A09 Günlükleme ve izleme | ✔ | Kritik işlemler denetim kaydına aynı transaction içinde yazılır. Günlüğe parola, token ve kişisel veri yazılmaz. Sağlık kontrolü ucu var. | Entegrasyon testlerinde `auditLog` kontrolleri |
| A10 SSRF | ✔ | Sunucu yalnızca sabit adreslere istek atar: GitHub API, depo, SMTP, ClamAV. Kullanıcının verdiği URL'ye sunucudan istek atılmaz. GitHub kullanıcı adı doğrulanıp yola eklenir. | `unit/scoring.test.ts` (GitHub kullanıcı adı ayrıştırma) |

## Kalan riskler

Açık değil, bilinçli sınırlar. Ayrıntısı [threat-model.md](threat-model.md) ve
[known-limitations.md](known-limitations.md) belgelerinde.

| Risk | Neden kabul edildi | Öneri |
| --- | --- | --- |
| 2FA yok | Ders kapsamı ve süre | Yönetici hesapları için TOTP |
| CSP'de `'unsafe-inline'` betik izni | Next.js satır içi başlatma betikleri. Dış betik yasak, kullanıcı içeriği betik olarak basılmaz. | Nonce tabanlı CSP |
| Genel istek sınırı fonksiyon kopyası başına bellekte | Vercel'de kopya sayısıyla çarpılır. Giriş, kayıt, sıfırlama, oy, yükleme ve yorum sınırları veritabanında ve ortak. | Paylaşılan sayaç (Redis vb.) |
| Canlıda virüs taraması yok | ClamAV Vercel fonksiyonlarında çalışmaz. İçerik imzası, tür, boyut, kota ve zip denetimleri yapılır; özel dosyalar yalnızca yetkili kişiye imzalı bağlantıyla açılır. | Ayrı bir ClamAV servisi ya da depo tarafında tarama |
| Canlıda kişiye özel sayfalarda `Cache-Control: public, max-age=0, must-revalidate` | Vercel'in varsayılanı; `max-age=0` ve `must-revalidate` ile saklanan kopya doğrulamasız sunulamaz, Vercel CDN'i saklamaz. Paylaşılan bir ara sunucu (kurum vekili) kuralları yanlış uygularsa kişiye özel sayfa saklanabilir. Düşük. | Oturum çerezi olan isteklerin yanıtına proxy'de `Cache-Control: private, no-store` |
| Commit yazar adresi kişisel e-posta | Git geçmişindeki her commit'in yazar/işleyen bilgisinde depo sahibinin kişisel e-posta adresi var. Gizli anahtar değil; kişisel bilgi. Geçmiş yeniden yazılmadı. | Sonraki commit'ler için GitHub'ın `noreply` adresi |

## Nasıl tekrarlanır

```bash
npm audit --audit-level=high
npx vitest run tests/unit/security.test.ts tests/unit/login.test.ts tests/unit/session.test.ts tests/unit/permissions.test.ts
TEST_DATABASE_URL=… npx vitest run --project integration tests/integration/acceptance

# Canlı (yalnızca okuma ve reddedilen istekler)
B=https://gamejam-site.vercel.app
curl -sI $B/ | grep -iE "content-security|strict-transport|x-frame|nosniff|referrer|permissions|opener"
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' http://gamejam-site.vercel.app/
curl -s -o /dev/null -w '%{http_code}\n' $B/panel
curl -s -X POST -w ' [%{http_code}]\n' $B/api/cron/jobs
curl -s -X POST -H "Origin: https://evil.example.com" -w ' [%{http_code}]\n' "$B/api/yukleme?islem=galeri&a=x"

# Hız sınırı (yerel üretim derlemesi)
npm run build && npx next start -p 3100 &
for i in $(seq 65); do curl -s -o /dev/null -X POST -H "X-Forwarded-For: 10.0.0.$i, 203.0.113.77" \
  -w '%{http_code}\n' http://localhost:3100/api/cron/jobs; done | sort | uniq -c
```
