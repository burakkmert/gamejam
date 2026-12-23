# Güvenlik raporu

- **Tarih:** 23 Aralık 2026
- **Sürüm:** `main` @ `ae76ed2`
- **Kapsam:** web uygulaması, HTTP uçları, sunucu eylemleri, dosya yükleme ve sunma, HTML5 oyun yalıtımı,
  veritabanı kuralları, bağımlılıklar, depo ve CI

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
| Bağımlılık taraması (`npm audit`) | **0 açık** |
| Sızan anahtar taraması (gitleaks, bütün git geçmişi) | **Temiz** (CI `security` işi) |
| Yetki ve erişim kabul testleri | KT-05, 06, 07, 11, 14, 16, 18, 19, 22, 23 **geçti** |
| Güvenlik başlıkları (canlı ölçüm) | Hepsi mevcut |
| Toplam otomatik test | 445 test, 0 başarısız ([test-report.md](test-report.md)) |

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

| # | Önem | Bulgu | Etkisi | Düzeltme | Doğrulama |
| --- | --- | --- | --- | --- | --- |
| B1 | **Yüksek** | İstemci IP'si `X-Forwarded-For` başlığının **ilk** değerinden alınıyordu. Bu değeri istemci kendisi yazabilir. | Her denemede farklı sahte adres yazılarak IP başına giriş denemesi sınırı (çok hesaba parola denemesi) ve halk oyu IP sınırı atlatılabiliyordu. E-posta başına sınır çalışmaya devam ediyordu. | `4f65c24`: vekil sunucunun eklediği **en sağdaki** değer kullanılır. Hız sınırı katmanı da aynı kuralı izler. | `unit/login.test.ts`; canlı ölçüm (aşağıda): 65 istek, her biri farklı sahte adresle, 60'tan sonra 429 |
| B2 | **Orta** | Oyun sürümü yüklenirken kilit tutan işlem, süre kontrolü için havuzdan **ikinci** bir veritabanı bağlantısı bekliyordu. | Jam bitimine yakın çok takım aynı anda yükleyince bağlantı havuzu tükeniyor, işlemler 5 sn'de zaman aşımına düşüyordu. Bu bir hizmet engelleme durumu. | `f012af9`: süre kontrolü işlemin kendi bağlantısıyla yapılır. Bütün transaction'lar aynı hata için tarandı, başka örnek yok. | `integration/perf`: 10 takım × 5 sürüm aynı anda, 0,3 sn, numaralar çakışmıyor |
| B3 | Düşük | Prisma CLI'nin bağımlılığı `mysql2` 3.24.4'te SQL enjeksiyonu açığı var ([GHSA-f763-mv98-7rv9](https://github.com/advisories/GHSA-f763-mv98-7rv9)). | Sömürülemezdi: uygulama PostgreSQL kullanır, `mysql2` çalışma anında hiç yüklenmez. Yalnızca tarama uyarısıydı. | `df09ab8`: Prisma 7.10.1'de kalınarak `overrides` ile 3.27.0'a sabitlendi. | `npm audit`: 0 açık |
| B4 | Düşük | CSP `img-src 'self'` idi. Galeri ve arşiv fotoğrafları depodan imzalı bağlantıyla geldiği için tarayıcı onları engelliyordu. | Güvenlik açığı değil, işlev hatası. Yanlış düzeltme (`img-src *`) açık doğururdu. | `88d72ea`: yalnızca `S3_ENDPOINT` kökeni img-src ve media-src'ye eklenir. Betik ve bağlantı izni verilmez. | `unit/security.test.ts`, uçtan uca konsol hatası testi |

Daha önceki geliştirme sırasında düzeltilenler:
- Genel istek sınırı, Next.js'in sayfa önyüklemelerini yanlış sınıflandırıp normal gezinmeyi engelliyordu.
  Artık tarayıcının `Sec-Fetch-Mode` başlığına bakılır.
- Dependabot büyük sürüm yükseltmeleri öneriyordu. Artık yalnızca küçük güncellemeleri önerir; büyük sürümler elle ve testle yükseltilir.

## Canlı ölçüm sonuçları

Ortam: üretim derlemesi, `http://localhost:3000`, örnek veriyle.

### Güvenlik başlıkları (`GET /`)

| Başlık | Değer | Ne sağlar |
| --- | --- | --- |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'unsafe-inline'; img-src 'self' data: blob: <depo>; connect-src 'self'; frame-src <oyun adresi> https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` | Dış betik, eklenti ve başka sitelere form gönderimi yasak. Sayfa başka sitede çerçevelenemez. |
| `X-Frame-Options` | `DENY` | Tıklama hırsızlığına karşı (eski tarayıcılar) |
| `X-Content-Type-Options` | `nosniff` | Dosya türü tahmini yapılmaz |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Adres çubuğundaki ayrıntı başka siteye gitmez |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` | Kullanılmayan tarayıcı yetkileri kapalı |
| `Cross-Origin-Opener-Policy` | `same-origin` | Başka sekmeden pencereye erişilemez |
| `Cache-Control` | `private, no-store` | Kişiye özel sayfa ara sunucularda saklanmaz |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` | Yalnızca `APP_URL` https olduğunda gönderilir. Yerel http ölçümde yoktur, bu beklenen davranıştır. |
| `X-Powered-By` | gönderilmiyor | Sunucu teknolojisi ilan edilmez |

### Kimlik ve yetki

| İstek (oturumsuz) | Yanıt | Beklenen |
| --- | --- | --- |
| `GET /panel`, `/yonetim`, `/yonetim/kullanicilar`, `/yonetim/etkinlikler/jam-2026-guz/basvurular` | 307 → `/giris` | ✔ |
| `GET /api/etkinlik/jam-2026-guz/hakedisler/{id}` | 401 `UNAUTHORIZED` | ✔ |
| `GET /api/etkinlik/jam-2026-guz/tema` | 401 `UNAUTHORIZED` | ✔ |
| `GET /api/dosyalar/{id}` (var olmayan ya da yetkisiz) | 404 `NOT_FOUND` | ✔ (varlık sızmaz) |
| `POST /api/cron/jobs` (anahtarsız) | 503, `CRON_SECRET` tanımlı değilken kapalı | ✔ |
| `GET /oyun-dosyasi/...` (uygulamanın kendi adresinden) | 404 | ✔ (oyunlar yalnızca ayrı kökende) |

Oturumlu senaryolar (başka öğrencinin transkripti, başka eğitmenin hakedişi, başka etkinliğin yönetimi,
başka jürinin puanı) entegrasyon ve uçtan uca testlerde denenir ve 404 ya da red döner:
KT-06, KT-07, KT-14, KT-18.

### Hız sınırı

| Deneme | Sonuç |
| --- | --- |
| Aynı istemciden 65 yazma isteği; her birinde `X-Forwarded-For` başına farklı sahte adres | 60 istek işlendi, sonraki 5 istek **429 Too Many Requests**, `Retry-After: 60` |

B1 düzeltmesinden önce aynı deneme sınırsız geçerdi.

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
| Genel istek sınırı sunucu başına bellekte | Tek sunuculu kurulum. Giriş, sıfırlama ve oy sınırları veritabanında. | Çok kopyada Redis |
| Virüs taraması isteğe bağlı | Ücretsiz barındırmada ClamAV ek bellek ister | Canlıda ClamAV kapsayıcısı |

## Nasıl tekrarlanır

```bash
npm audit --audit-level=high
npx vitest run tests/unit/security.test.ts tests/unit/login.test.ts tests/unit/session.test.ts tests/unit/permissions.test.ts
TEST_DATABASE_URL=… npx vitest run --project integration tests/integration/acceptance
npm run build && npm run start &
curl -sI http://localhost:3000/ | grep -iE "content-security|x-frame|nosniff|referrer|permissions|opener"
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/panel
curl -s -X POST -w ' [%{http_code}]\n' http://localhost:3000/api/cron/jobs
```
