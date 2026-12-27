# Tehdit analizi

Bu belge platformun korunan varlıklarını, güven sınırlarını ve olası saldırıları listeler. Her tehdit için
hangi kontrolün koruduğu ve hangi testin bunu doğruladığı yazılıdır. Yöntem STRIDE'dır:
- **S**poofing: kimliğe bürünme;
- **T**ampering: kurcalama;
- **R**epudiation: inkâr;
- **I**nformation disclosure: bilgi sızması;
- **D**enial of service: hizmet engelleme;
- **E**levation of privilege: yetki yükseltme.

Başvuru noktası OWASP ASVS 4 seviye 2'dir. Kontrollerin ayrıntısı [security.md](security.md),
[auth.md](auth.md) ve [file-security.md](file-security.md) belgelerindedir.

## Korunan varlıklar

| Varlık | Neden değerli | Nerede |
| --- | --- | --- |
| Öğrenci kişisel verisi: ad, öğrenci numarası, telefon, not ortalaması | Kişisel veri; sızarsa öğrenciye zarar verir | `Application` tablosu |
| Transkriptler | Kişisel ve akademik belge | Özel kova, yalnızca imzalı bağlantıyla |
| Eğitmen ücretleri ve hakedişler | Gizli mali bilgi | `Payout`, `RateCard` |
| Jüri puanları ve sonuçlar | Yarışmanın adaleti | `JuryScore`, `PublicVote` (değiştirilemez) |
| Gizli jam teması | Açıklanmadan önce bilinirse yarışma bozulur | `JamTheme` |
| Hesaplar ve oturumlar | Ele geçirilirse rolün bütün yetkileri kullanılır | `User`, `Session` |
| Sertifikalar | Sahte belge üretilmemeli | `Certificate` (QR ile doğrulanır) |
| Gizli anahtarlar: veritabanı, S3, SMTP, QR ve oyun imzası, cron | Bütün sistemin kontrolü | Yalnızca sunucu ortam değişkenleri |

## Güven sınırları

1. **Tarayıcı → uygulama.** Bütün girdi güvenilmezdir: form, adres, başlık ve dosya. Uygulama sunucuda yeniden doğrular.
2. **Uygulama → veritabanı / depo / SMTP / GitHub / ClamAV.** Uygulama yalnızca kendi kimlik bilgileriyle bağlanır. Dış servis kesintisi de bir tehdit sayılır.
3. **HTML5 oyunlar → uygulama.** Katılımcının yüklediği kod güvenilmez kabul edilir. Ayrı bir kökende (`GAMES_ORIGIN`), çerezsiz ve kum havuzunda çalışır.
4. **Rol sınırları.** Ziyaretçi, başvuru sahibi, katılımcı, eğitmen, jüri, organizatör ve sistem yöneticisi birbirinden ayrıdır. Bir etkinlikteki rol başka etkinlikte geçmez.

## Tehditler ve karşılıkları

| # | STRIDE | Tehdit | Kontrol | Doğrulayan test |
| --- | --- | --- | --- | --- |
| T1 | S | Parola tahmini, kimlik bilgisi doldurma | Argon2id. E-posta başına 15 dakikada 5, IP başına 20 başarısız deneme sınırı. IP adresi vekilin eklediği değerden alınır, istemci uyduramaz. Hata mesajı hangi bilginin yanlış olduğunu söylemez. | `unit/login.test.ts`, `e2e/giris.spec.ts` |
| T2 | S | Çalınan ya da tahmin edilen oturum | 256 bit rastgele oturum değeri. Veritabanında yalnızca özeti tutulur. Çerez HttpOnly, Secure, SameSite=Lax. Şifre değişince ve hesap pasifleşince oturumlar silinir. | `unit/session.test.ts`, `integration/accounts.test.ts` |
| T3 | S | Sıfırlama veya davet bağlantısının yeniden kullanılması | Tek kullanımlık, süreli token; veritabanında özeti tutulur. Kullanılınca `usedAt` dolar. Geçici şifre ilk girişte değiştirilmeden hiçbir sayfa açılmaz. | KT-05 (entegrasyon + E2E) |
| T4 | E | Başkasının kaydına erişim (IDOR/BOLA): transkript, hakediş, takım, başvuru | Her istekte rol → izin ve kaynak sahipliği kontrolü. Etkinlik kimliği oturumdaki role bağlanır. Yetkisiz isteğe 404 döner, kaydın varlığı sızmaz. | KT-06, KT-07, KT-18 (entegrasyon + E2E) |
| T5 | E | Arayüzde gizlenen işlemin doğrudan çağrılması | Yetki arayüzde değil sunucu eyleminin ve servisin içinde kontrol edilir. Arşivlenmiş etkinlikte yazma kapanır. | `unit/permissions.test.ts`, KT-07 |
| T6 | T | SQL enjeksiyonu | Bütün sorgular Prisma ile parametreli. Ham SQL yalnızca etiketli şablonla (`$queryRaw\`…${x}\``) yazılır; o da parametrelidir. | Kod incelemesi, tip kontrolü |
| T7 | T | XSS (yorum, başvuru metni, oyun açıklaması) | React çıktıyı kaçışlar; ham HTML basılmaz. CSP dış betiğe izin vermez (`script-src 'self'`). `object-src 'none'`, `base-uri 'self'`. | `unit/security.test.ts`, E2E güvenlik başlıkları |
| T8 | T | CSRF | Sunucu eylemleri köken denetimi yapar. Yükleme ucu (`POST /api/yukleme`) `Origin` başlığını `APP_URL` ile karşılaştırır. Çerez SameSite=Lax. Veri değiştiren GET ucu yoktur. `form-action 'self'`. | Mimari kural (bkz. [api.md](api.md)); `integration/upload-route.test.ts`, uçtan uca `yukleme.spec.ts` |
| T9 | T | Zararlı dosya, uzantısı değiştirilmiş dosya | Uzantı değil içerik imzası (magic bytes) kontrol edilir. Boyut ve kota sınırı var. `CLAMAV_HOST` verilmişse ClamAV taraması yapılır, tarayıcıya ulaşılamazsa yükleme reddedilir (canlıda, Vercel'de ClamAV yok; bkz. kalan riskler). Dosya adı yol olarak kullanılmaz, anahtar rastgeledir. Zip içinde yol aşımı (`../`), çalıştırılabilir dosya ve başlıktakinden büyük açılan dosya (sıkıştırma bombası) reddedilir. | KT-19 |
| T10 | E | HTML5 oyunun oturum çalması ya da uygulamayı kontrol etmesi | Oyun ayrı kökende sunulur; oraya çerez gitmez. `iframe sandbox="allow-scripts"` (allow-same-origin yok). Kendi CSP'si `sandbox` içerir. Erişim süreli imzalı token ile yapılır. Uygulamanın kendi adresinden istenirse 404. | KT-23 |
| T11 | T | Kesinleşen puanın, sürümün, hakedişin değiştirilmesi | Veritabanı tetikleyicileri güncellemeyi ve silmeyi reddeder; uygulama kodu hata yapsa da korur. Düzeltme yeni kayıt olarak eklenir ve denetlenir. | KT-14, KT-16, KT-17 |
| T12 | T | Yarış durumu: son kontenjana iki kabul, iki sürüm aynı numarayla, çift oy, çift yoklama | Satır kilidi (`FOR UPDATE`) ve tekil indeksler kullanılır. Kilit tutan işlem tek bağlantıyla çalışır. | KT-01, KT-02, KT-09, KT-24, `integration/perf` |
| T13 | I | Gizli temanın erken okunması | Sunucu saatine göre karar verilir; açıklanmadan önce başlık ve açıklama hiçbir yanıta girmez. | KT-11 |
| T14 | I | Kişisel verinin genel arşivde ya da günlüklerde görünmesi | Arşiv sorguları yalnızca belirli alanları seçer (öğrenci no, telefon yok). Günlüğe parola, token ve kişisel veri yazılmaz. Hata mesajı ayrıntı vermez. Saklama süresi dolan veri silinir. | `unit/archive.test.ts`, `integration/retention.test.ts` |
| T15 | I | Özel dosya bağlantısının paylaşılması | İmzalı bağlantı 5 dakika geçerlidir. `Cache-Control: private, no-store` ve `Referrer-Policy: no-referrer`. Silinen dosyaya erişilemez. | KT-06, `unit/applications.test.ts` |
| T16 | I | Gizli anahtarın depoya ya da istemciye sızması | `.env` git dışında. Anahtarlar yalnızca sunucuda okunur. CI her gönderimde depo geçmişini gitleaks ile tarar. | CI `security` işi |
| T17 | I | Tıklama hırsızlığı, MIME karışıklığı | `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, HSTS (https). | E2E güvenlik başlıkları |
| T18 | R | "Bu kararı ben vermedim" | Kritik işlemler denetim kaydına işlemle aynı transaction içinde yazılır: kabul ve ret, elle karar ve gerekçesi, puan, hakediş onayı ve düzeltmesi, rol değişikliği, tema, arşivleme, saklama işi. Kimin, ne zaman, neyi neyden neye değiştirdiği tutulur. | Entegrasyon testlerinde `auditLog` kontrolleri |
| T19 | D | İstek seli, kaba kuvvet | IP başına dakikalık genel sınır (429 ve `Retry-After`). Giriş, sıfırlama ve oy için veritabanında ek sınır. Yükleme boyutu ve kota sınırı. | `unit/security.test.ts`, yük testi |
| T20 | D | Dış servis kesintisi (SMTP, GitHub, depo) | E-posta kuyruğu ve yeniden deneme. GitHub yoksa puan "bekliyor" kalır, organizatör elle verir. Depo hatası kayıt işaretlemez, sonra yeniden denenir. | KT-04, KT-21, `integration/retention.test.ts` |
| T21 | E | Bağımlılıktaki bilinen açık | `npm audit` (yüksek ve kritik) her gönderimde çalışır. Dependabot güvenlik güncellemesi açar. | CI `security` işi |
| T22 | S | Sahte sertifika | Her sertifikanın benzersiz numarası ve QR doğrulama sayfası var. İptal edilen belge "geçersiz" görünür. | KT-22 |
| T23 | S | Kişisel e-postaya geçişte başkasının okul adresini ya da numarasını kullanmak; kaydı kilitlemek; başkasının açık oturumuyla adresi değiştirmek; hesap varlığını yoklamak | Geçiş yalnızca doğrulanmamış hesapta, kayıt oturumundan ya da doğru şifreyle; kişi ve IP başına sınır, eski bağlantılar geçersiz, diğer oturumlar kapanır. Okul adresi ve numara yalnızca beyan sütunlarına yazılır, doğrulanmış sayılmaz; öğrencilik organizatör transkripti inceleyince doğrulanır ve doğrulanmadan kabul, asil, yedek sunucuda reddedilir. Okul adresi `User.email`'den çıktığı için gerçek sahip normal yoldan kaydolabilir; beyan o arada doğrulanmış bir hesaba aitse onay reddedilir. Bütün çakışmalarda tek genel mesaj; denetim kaydında yalnızca alan adları. | `integration/personal-email.test.ts`, `unit/personal-email.test.ts`, uçtan uca `kisisel-eposta.spec.ts` |

## Kalan riskler

- Genel istek sınırı bellekte, sunucu başına tutulur. Canlıda (Vercel) birden çok fonksiyon kopyası çalıştığı için toplam sınır kopya sayısıyla çarpılır. Giriş, kayıt, sıfırlama, oy, yükleme ve yorum sınırları veritabanında olduğu için bundan etkilenmez.
- Canlıda virüs taraması yok (ClamAV Vercel'de çalışmaz). İçerik imzası, tür, boyut, kota ve zip denetimleri yapılır; özel dosyalar yalnızca yetkili kişiye imzalı bağlantıyla açılır.
- Geniş çaplı (çok IP'li) saldırıya karşı uygulama katmanı yetmez; barındırma sağlayıcısının DDoS koruması kullanılır.
- `script-src` içinde `'unsafe-inline'` var. Sebebi Next.js'in satır içi başlatma betikleri. Nonce kullanmak her sayfayı dinamik çizmeye zorlardı. Kullanıcı içeriği betik olarak basılmadığı ve dış betik yasak olduğu için risk düşüktür.
- İki aşamalı doğrulama (2FA) yok; yönetici hesapları için önerilir ([known-limitations.md](known-limitations.md)).
- Yedekler kişisel veri içerir. Şifreli ve erişimi kısıtlı bir yerde tutulmaları kurulumu yapanın sorumluluğundadır ([backup.md](backup.md)).
