# BAÜN Game Jam — Oyun Geliştirme Kampı ve Game Jam Yönetim Platformu

Balıkesir Üniversitesi Bilgisayar Mühendisliği, İleri İnternet Programlama dönem projesi.

Platform, bir oyun geliştirme kampının ve game jam'in bütün yaşam döngüsünü tek yerden yönetir:
- başvuru, puanlama ve kabul;
- eğitim programı, QR ile yoklama ve eğitmen hakedişleri;
- takım kurma, tema açıklama ve oyun teslimi;
- jüri değerlendirmesi, halk oylaması ve sonuçlar;
- sertifika, bütçe raporları ve geçmiş etkinliklerin arşivi.

Arayüz bir **oyun odası** olarak tasarlandı: ana sayfada konsolda oynayan bir çocuğun odası var; TV, atari
makineleri, kupa dolabı, fotoğraf ipi, görev haritası ve kaset rafı birer modüle açılır. Üst menü konsolun ön
yüzüdür, bağlantıları kasetlerdir. Ayrıntı: [docs/design.md](docs/design.md).

- **Canlı uygulama:** https://gamejam-site.vercel.app (HTML5 oyunlar ayrı adresten açılır: https://gamejam-oyun.vercel.app)
- **Kaynak kod:** https://github.com/burakkmert/gamejam

## Özellikler

| Alan | Neler var |
| --- | --- |
| Hesap ve oturum | Kayıt ve e-posta doğrulama, tek kullanımlık ve süreli şifre sıfırlama, davetle hesap açma, ilk girişte zorunlu şifre değişikliği, oturum iptali, başarısız girişlere hız sınırı |
| Etkinlik ve tema | Etkinlik oluşturma ve kopyalama, sponsorlar ve SSS, aşamalar (başvuru → eğitim → yarışma → sonuç), etkinliğe özel renk, yazı tipi ve logo; tema sürümleri eski etkinlikleri etkilemez |
| Başvuru ve seçim | Dinamik başvuru formu, transkript yükleme, otomatik ve rubrikli puanlama (GitHub verisi dâhil), kontenjan, asil ve yedek listeler, gerekçeli elle karar, katılım onayı, süresi dolan davette sıradaki yedeğe geçiş |
| Eğitim kampı | Program (liste ve takvim, `.ics` dışa aktarma), materyaller, QR ile süreli yoklama, devamsızlık uyarısı, eğitmen ve yardımcı hakedişleri |
| Takım ve jam | Kategori dengeli takım üretimi, çalışma alanları, gizli tema (açıklanma saatine kadar okunamaz), yaratıcı girdiler, destek talepleri |
| Oyun teslimi | Sürümlü teslim (HTML5 zip veya bağlantı), son tarih ve uzatma, kesinleştirme; HTML5 oyunlar ayrı adreste, oturum ve veriden yalıtılmış çalışır |
| Değerlendirme | Ağırlıklı jüri kriterleri, jüri ataması, değiştirilemez puanlar, ödüller, halk oylaması |
| Sosyal ve arşiv | Galeri ve canlı paylaşım duvarı, duyurular ve bildirimler, geçmiş etkinlik arşivi |
| Belge ve rapor | QR doğrulamalı PDF sertifikalar (iptal edilebilir), bütçe, envanter ve ikram, istatistikler ve tekrar başvuru raporu (CSV/PDF) |
| Yönetim | Rol ve etkinlik bazlı yetki, kullanıcı yönetimi, fakülte ve bölümler, denetim kaydı, veri saklama işi, yedekleme |

## Teknolojiler

Next.js 16 (App Router, sunucu bileşenleri ve sunucu eylemleri) · React 19 · TypeScript · PostgreSQL 17 ·
Prisma 7 · Zod 4 · Tailwind CSS 4 · S3 uyumlu dosya deposu · ClamAV · Vitest · Playwright.
Seçim gerekçeleri ve mimari: [docs/architecture.md](docs/architecture.md).

## Hızlı başlangıç (yerel)

Gerekenler: Node.js 22 veya üstü, Docker (PostgreSQL, dosya deposu, e-posta ve virüs tarayıcı için).

```bash
git clone https://github.com/burakkmert/gamejam.git
cd gamejam
cp .env.example .env              # yerel değerler hazır; gizli anahtar içermez
docker compose up -d              # PostgreSQL, test veritabanı, dosya deposu, Mailpit, ClamAV
npm install
npx prisma migrate deploy         # şemayı kurar
npm run storage:init              # dosya kovalarını oluşturur
npm run db:seed                   # örnek veri ve demo hesaplar
npm run dev                       # http://localhost:3000
```

Uygulamanın gönderdiği e-postalar http://localhost:8025 (Mailpit; `MAIL_UI_PORT` değiştirildiyse o port) adresinde görünür. E-posta gelmediyse kuyruğu `npm run jobs:run` ile işletin; gönderilemeyen e-postanın nedeni organizatörün E-postalar sekmesinde ve Yönetim → E-posta durumu sayfasında yazar.

Bu portlardan biri başka bir projede kullanılıyorsa (`port is already allocated`), `.env` içinde `DB_PORT`,
`DB_TEST_PORT`, `MAIL_SMTP_PORT` ve `MAIL_UI_PORT` ile başka port seçin; `DATABASE_URL`, `TEST_DATABASE_URL` ve
`SMTP_PORT` da aynı portları göstermelidir. Mailpit bu durumda `http://localhost:<MAIL_UI_PORT>` adresindedir. Ayrıntılı kurulum
ve canlıya alma: [docs/deployment.md](docs/deployment.md).

## Demo hesaplar

Hepsinin şifresi `GameJam-Demo-2027`. Bu şifre yalnızca yerel veritabanı içindir: veritabanı yerel değilse örnek
veri ancak `DEMO_PASSWORD` ile verilen başka bir şifreyle yüklenir, aksi hâlde `npm run db:seed` hiçbir şey yazmadan durur.

**Canlı sitede** aşağıdaki demo hesaplar ve üç örnek etkinlik (başvurusu açık, eğitim/yarışma aşamasında, arşivlenmiş)
vardır. Yukarıdaki şifre canlıda çalışmaz; **canlı demo şifresi ayrıca verilir.** Gerçek yönetici hesabı demo
hesaplardan ayrıdır ve `npm run admin:create` ile açılır. Canlı demo şifresi `npm run demo:password -- --env .env.canli`
ile değiştirilir ([docs/deployment.md](docs/deployment.md)).

| Rol | E-posta |
| --- | --- |
| Sistem yöneticisi | `admin@gamejam.local` |
| Organizatör | `organizator@gamejam.local` |
| Eğitmen | `egitmen@gamejam.local` |
| Yardımcı eğitmen | `yardimci@gamejam.local` |
| Jüri | `juri@gamejam.local` |
| Katılımcı (kabul edilmiş öğrenci) | `katilimci@ogr.gamejam.local` |
| Başvuru sahibi | `basvuru@ogr.gamejam.local` |
| İlk girişte şifre değiştirmesi gereken hesap | `yeni@gamejam.local` |

Örnek veri tamamen sentetiktir; gerçek öğrenci verisi kullanılmaz.

## Örnek etkinlikler

| Etkinlik | Adres | Durum |
| --- | --- | --- |
| Oyun Geliştirme Kampı 2027 Bahar | `/etkinlik/kamp-2027-bahar` | Başvurusu açık |
| Game Jam 2026 Güz | `/etkinlik/jam-2026-guz` | Eğitim ve yarışma aşamasında: takımlar, teslimler, jüri |
| Game Jam 2025 | `/arsiv/jam-2025` | Tamamlanmış ve arşivlenmiş: sonuçlar, galeri, sertifikalar |

## Komutlar

| Komut | Ne yapar |
| --- | --- |
| `npm run dev` / `build` / `start` | Geliştirme sunucusu, üretim derlemesi, üretim sunucusu |
| `npm run lint` / `typecheck` | Kod denetimi ve tip kontrolü |
| `npm run test` | Birim ve entegrasyon testleri |
| `npm run test:e2e` / `test:perf` / `test:report` | Uçtan uca testler, yük testi, test raporu |
| `npm run db:migrate` / `db:seed` | Yeni migrasyon (geliştirme) ve örnek veri |
| `npm run jobs:run` | Zamanlanmış işleri elle çalıştırır (e-posta kuyruğu, davetler, hatırlatmalar, veri saklama) |
| `npm run backup` / `restore` | Veritabanı ve dosya deposunu yedekler, yedekten geri yükler |
| `npm run docs:permissions` | Yetki matrisini koddan yeniden üretir |

## Belgeler

| Belge | İçerik |
| --- | --- |
| [Mimari ve teknoloji gerekçeleri](docs/architecture.md) | Katmanlar, klasör düzeni, istek akışı, uzun işlemler, dış servis kesintileri |
| [Kurulum ve canlıya alma](docs/deployment.md) | Ortam değişkenleri, üretim kurulumu, zamanlanmış işler, kontrol listesi |
| [Veri modeli (ER diyagramı)](docs/er-diagram.md) | Tablolar, ilişkiler, kısıtlar, indeksler |
| [Yetki matrisi](docs/permission-matrix.md) | Rol × izin tablosu (koddan üretilir) |
| [API](docs/api.md) | HTTP uçları, sunucu eylemleri, hata biçimi |
| [Güvenlik](docs/security.md) · [Tehdit analizi](docs/threat-model.md) · [Güvenlik raporu](docs/security-report.md) | Kontroller, tehditler ve karşılıkları, denetim bulguları ve canlı ölçümler |
| [Kimlik doğrulama](docs/auth.md) · [Dosya güvenliği](docs/file-security.md) | Oturum, şifre, dosya kontrolleri |
| [Veri saklama ve silme](docs/data-retention.md) | Hangi veri ne kadar tutulur, nasıl silinir |
| [Yedekleme ve geri yükleme](docs/backup.md) | Yedek alma, doğrulama, geri yükleme tatbikatı |
| [Testler](docs/testing.md) · [Test raporu](docs/test-report.md) | Test katmanları, son çalıştırmanın sonuçları, KT-01…KT-24 |
| [Bilinen sınırlılıklar](docs/known-limitations.md) | Bilinçli olarak dışarıda bırakılanlar |
| [Sürüm notları](CHANGELOG.md) | Sürümler ve değişiklikler |
| Modüller | [Etkinlik](docs/events.md), [başvuru](docs/applications.md), [eğitim](docs/trainings.md), [hakediş](docs/payouts.md), [yaratıcı girdi](docs/creative.md), [takım](docs/teams.md), [jam](docs/jam.md), [oyun](docs/games.md), [jüri](docs/jury.md), [bildirim](docs/notifications.md), [galeri](docs/gallery.md), [sertifika](docs/certificates.md), [bütçe ve raporlar](docs/budget-reports.md), [arşiv](docs/archive.md), [tasarım](docs/design.md) |

## Lisans ve kullanım

Ders projesi olarak hazırlanmıştır. Logo ve kurum adı Balıkesir Üniversitesi'ne aittir.
