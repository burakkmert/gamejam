# Mimari ve teknoloji gerekçeleri

## Genel bakış

Uygulama tek bir Next.js projesidir: arayüz ve sunucu aynı kod tabanında, aynı TypeScript tipleriyle
yazılır. Kalıcı veri PostgreSQL'de, dosyalar S3 uyumlu bir depoda tutulur. Uzun süren ve dış servise
bağlı işler (e-posta, PDF, küçük görsel) istek sırasında değil, zamanlanmış bir işle arka planda yapılır.

```mermaid
flowchart LR
  B[Tarayıcı] -->|HTTPS| P[proxy.ts<br/>güvenlik başlıkları, hız sınırı,<br/>korumalı sayfa yönlendirmesi]
  P --> RSC[Sunucu bileşenleri<br/>sayfalar]
  P --> SA[Sunucu eylemleri<br/>formlar]
  P --> RH[Route handler'lar<br/>dosya, JSON, CSV/PDF]
  RSC --> M[Modüller<br/>src/modules: iş kuralları + servisler]
  SA --> M
  RH --> M
  M --> DB[(PostgreSQL<br/>kısıtlar, tetikleyiciler)]
  M --> S3[(S3 depo<br/>genel / özel / oyun kovaları)]
  M --> Q[EmailMessage kuyruğu]
  C[Zamanlayıcı] -->|Bearer CRON_SECRET| J[/api/cron/jobs/]
  J --> Q --> SMTP[SMTP]
  J --> M
  M -. tarama .-> AV[ClamAV]
  M -. profil .-> GH[GitHub API]
  B -->|ayrı köken, çerezsiz| G[GAMES_ORIGIN<br/>/oyun-dosyasi]
  G --> S3
```

**Canlıda** uygulama Vercel'de (Hobby, `fra1` bölgesi) sunucusuz fonksiyonlar olarak çalışır:
`https://gamejam-site.vercel.app` uygulama, `https://gamejam-oyun.vercel.app` aynı yayının HTML5 oyunlara ayrılmış
ikinci adıdır (`GAMES_ORIGIN`). Veritabanı, dosya deposu ve zamanlayıcı Supabase'tedir (PostgreSQL, Storage,
pg_cron). Zamanlayıcı kutusu canlıda pg_cron, virüs tarayıcısı (ClamAV) canlıda kapalıdır
([known-limitations.md](known-limitations.md)). Kurulum adımları: [deployment.md](deployment.md).

## Katmanlar

| Katman | Yer | Sorumluluk |
| --- | --- | --- |
| Sunum | `src/app` (sayfalar), `src/components` | Sayfa ve form çizimi. Veri doğrudan sunucu bileşeninde okunur; istemciye yalnızca gereken alanlar gider. |
| Giriş noktaları | `src/app/**/actions.ts`, `src/app/**/route.ts` | Oturumu ve yetkiyi kontrol eder, girdiyi Zod şemasıyla doğrular, modül servisini çağırır, hatayı kullanıcıya uygun mesaja çevirir. İş kuralı içermez. |
| İş mantığı | `src/modules/<alan>/rules.ts` | Saf fonksiyonlar: puanlama, kontenjan, takım dağıtımı, son tarih, devamsızlık eşiği, saklama süresi. Veritabanına dokunmaz; birim testleri buradadır. |
| Servis | `src/modules/<alan>/service.ts` | Kuralları veriye uygular: transaction, satır kilidi, denetim kaydı, bildirim ve e-posta kuyruğu. |
| Altyapı | `src/lib` | Veritabanı istemcisi, kimlik ve yetki (`auth`, `authz`), dosya deposu ve dosya doğrulama (`storage`), e-posta (`mail`), hata sınıfları, ortam değişkeni şeması, güvenlik başlıkları. |
| Veri | `prisma/schema.prisma`, `prisma/migrations`, `prisma/sql` | Şema, migrasyonlar ve değiştirilemezlik tetikleyicileri. |

Bağımlılık yönü tek yönlüdür: `app → modules → lib`. Modüller birbirini yalnızca dışa açık servis
fonksiyonlarıyla kullanır.

**Merkezi hata yönetimi:** servisler `src/lib/errors.ts` içindeki sınıfları fırlatır: `ValidationError`,
`NotFoundError`, `ForbiddenError`, `ConflictError`, `RateLimitError`.
- Sunucu eylemleri bunları `errorToFormState` ile form mesajına çevirir.
- Route handler'lar aynı sınıfları `{ error: { code, message } }` biçiminde JSON'a çevirir.
- Beklenmeyen hata sunucu günlüğüne yazılır. Kullanıcı yalnızca genel bir mesaj ve hata kodu görür (`app/error.tsx`).

**Yetki** her istekte sunucuda kontrol edilir.
- Kullanıcının etkinlikteki rolleri izinlere çevrilir: `can(actor, "applications.view")`.
- Kaynak sahipliği ayrıca denetlenir: kendi başvurusu, kendi takımı, kendi hakedişi.
- Başkasına ait kayıt istenirse yanıt 403 değil 404'tür; kaydın varlığı sızmaz.
- Arşivlenmiş etkinlikte yazma izinleri kapanır.
- Matris koddan üretilir: [permission-matrix.md](permission-matrix.md).

## Veri bütünlüğü ve eş zamanlılık

- **Mükerrer kayıt veritabanında engellenir.** Örnekler: aynı etkinliğe ikinci başvuru, aynı
  oturuma ikinci yoklama, aynı jürinin aynı oyuna ikinci değerlendirmesi, aynı etkinlikte ikinci halk oyu
  (tekil indeksler).
- **Kota ve sıra gerektiren işlemler satır kilidiyle (`SELECT … FOR UPDATE`) yapılır:**
  - son kontenjana iki eş zamanlı kabul;
  - sürüm numarası verme;
  - çalışma alanı kapasitesi.

  Kilit tutan işlem bütün sorgularını kendi bağlantısıyla yapar. İkinci bir bağlantı beklerse yük altında
  bağlantı havuzu tükenir; ölçümlü eş zamanlılık testi bu hatayı yakaladı ve hata düzeltildi.
- **Değiştirilemez kayıtlar** veritabanı tetikleyicileriyle korunur (`prisma/sql/*.sql`):
  - kesinleşen oyun sürümü;
  - gönderilen jüri puanı;
  - onaylanmış hakediş ve düzeltmeleri.

  Düzeltme, eskisinin üzerine yazılarak değil, yeni bir kayıtla yapılır.
- **Geçmiş korunur.** Yeni tema sürümü eski etkinliğin görünümünü değiştirmez. Hakediş, onay anındaki
  ücretin kopyasını tutar. Arşivlenmiş etkinlik salt okunurdur.

## Uzun işlemler ve dış servis kesintileri

| Servis | Kesintide ne olur |
| --- | --- |
| SMTP | E-posta işle aynı transaction içinde kuyruğa (`EmailMessage`) yazılır. Gönderim cevaptan hemen sonra (`after()`) ya da `BACKGROUND_JOBS=cron` ise zamanlanmış işte yapılır; başarısız olursa zamanlanmış iş artan bekleme süresiyle yeniden dener. Kabul kaydı korunur (KT-04). |
| GitHub API | Başvuru puanı GitHub verisi olmadan hesaplanır ve "veri alınamadı" olarak işaretlenir. Organizatör elle puan verebilir (KT-21). |
| ClamAV | `CLAMAV_HOST` verilmişse ve tarayıcıya ulaşılamıyorsa yükleme reddedilir. Taranmamış dosya kabul edilmez (KT-19). |
| Dosya deposu | Yükleme hata mesajıyla reddedilir. Saklama işi depoya ulaşamazsa kaydı işaretlemez, sonraki çalıştırmada yeniden dener. |
| PDF ve küçük görsel | Sertifika PDF'i ve galeri küçük görselleri kuyruktan arka planda üretilir. İstek beklemez. |

Zamanlanmış işler tek bir uçtan çalışır: `POST /api/cron/jobs`; işlerin listesi `src/modules/jobs/scheduled.ts`
içindedir (`npm run jobs:run` de aynı listeyi çalıştırır). Canlıda Supabase pg_cron bu ucu dakikada bir çağırır
(`supabase/cron.sql`; adres ve anahtar Supabase Vault'ta). Her iş kaydı önce koşullu bir güncellemeyle sahiplenilir, bu yüzden üst üste ya da
arka arkaya çalışan iki çalıştırma bir e-postayı, hatırlatmayı ya da daveti iki kez göndermez
(`tests/integration/scheduled-jobs.test.ts`).

Canlıda (Vercel) cevaptan sonraki işler `after()` ile yapılır: e-posta kuyruktan cevap gönderildikten hemen sonra
gider, kullanıcı beklemez. Gönderilemezse zamanlanmış iş yeniden dener. Cevaptan sonra işlemci vermeyen
ortamlarda (ör. Cloud Run) `BACKGROUND_JOBS=cron` ile bu işlerin hepsi zamanlanmış işe bırakılır
(`src/lib/background.ts`).

## Ortamların ayrılması

| Ortam | Veritabanı | Dosya | E-posta |
| --- | --- | --- | --- |
| Geliştirme | `docker compose`: `db` (5432) | RustFS (yerel S3) | Mailpit (gönderilmez, arayüzde görünür) |
| Test | `db-test` (5433, bellekte), `TEST_DATABASE_URL` | Testte taklit edilir | Kuyruğa yazılır, gönderilmez |
| Üretim (canlı) | Supabase PostgreSQL 17 (Vercel `fra1` bölgesinden, havuz üzerinden TLS) | Supabase Storage, üç özel kova; yükleme tarayıcıdan doğrudan | Gmail SMTP; `gamejam.local` demo adreslerine gönderilmez |

Ortam değişkenleri başlangıçta Zod şemasıyla doğrulanır (`src/lib/env-schema.ts`). Eksik ya da hatalı
değişkenle uygulama açılmaz. Gizli anahtarlar yalnızca sunucuda okunur ve istemci koduna girmez.

## Teknoloji seçimleri ve gerekçeleri

| Seçim | Neden | Değerlendirilen alternatif |
| --- | --- | --- |
| **Next.js (App Router)** | Sayfa, form işleyici ve API aynı projede ve aynı tiplerle. Sunucu bileşenleri veriyi sunucuda okur, istemciye gizli alan sızmaz. Sunucu eylemleri CSRF'e karşı köken denetimi yapar. | Ayrı React SPA + Express API: iki proje, iki tip tanımı, CORS ve CSRF'i elle yönetmek |
| **TypeScript** | Veritabanı modelinden forma kadar uçtan uca tip güvenliği. Yeniden düzenlemede hatalar derlemede yakalanır. | JavaScript |
| **PostgreSQL** | İlişkisel model, tekil indeks, yabancı anahtar, satır kilidi, tetikleyici ve transaction. Kota, mükerrer kayıt ve değiştirilemezlik kuralları veritabanı düzeyinde uygulanabilir. | MongoDB: ilişkiler ve transaction kuralları uygulama koduna kalır |
| **Prisma** | Şemadan üretilen tipli sorgular, sürümlü migrasyonlar. Gerektiğinde ham SQL (kilit, tetikleyici) kullanılabilir. | Ham SQL: tip güvenliği yok; TypeORM: daha zayıf tip çıkarımı |
| **Zod** | Aynı şema hem formda hem sunucuda doğrular, alan alan Türkçe hata mesajı verir. | Elle doğrulama |
| **S3 uyumlu depo** | Dosyalar uygulama sunucusunda değil depoda. Özel dosyalar kısa ömürlü imzalı bağlantıyla sunulur. Genel, özel ve oyun dosyaları ayrı kovalardadır. Yerelde RustFS, canlıda herhangi bir S3 servisi. | Sunucu diskine yazmak: yedekleme, ölçekleme ve izolasyon zor |
| **Argon2id** | Parola özeti için güncel öneri (OWASP). Bellek açısından pahalı olduğundan kaba kuvvet saldırısı yavaşlar. | bcrypt |
| **Kendi oturum yönetimi** | Veritabanında tutulan oturum anında iptal edilebilir (şifre değişince diğer bütün oturumlar kapanır). Çerezde yalnızca rastgele bir değer, veritabanında onun özeti durur. | JWT: süresi dolmadan iptal edilemez |
| **Tailwind CSS** | Etkinliğe özel tema renkleri CSS değişkenleriyle. Tasarım tutarlılığı ortak bileşenlerle sağlanır. | Bileşen kütüphanesi: özgün oyun odası tasarımına uymuyor |
| **Vitest + Playwright** | Saf kurallar için hızlı birim testleri, gerçek PostgreSQL'de entegrasyon testleri, gerçek tarayıcıda uçtan uca ve erişilebilirlik testleri. | Jest: ESM ve TypeScript ayarı daha zahmetli |

## Klasör düzeni

```
src/
  app/                 sayfalar, sunucu eylemleri (actions.ts), route handler'lar (route.ts)
    api/               JSON, dosya ve zamanlanmış iş uçları
    yonetim/           organizatör ve yönetici paneli
    etkinlik/[slug]/   katılımcı tarafı: başvuru, program, takım, galeri, jüri
  components/          ortak arayüz: form ve onay penceresi, oyun odası (room/), konsol menüsü, tema şeridi
  modules/<alan>/      rules.ts (saf kurallar) + service.ts (veri) + şemalar
  lib/                 auth, authz, storage, mail, errors, env, güvenlik başlıkları
  proxy.ts             her istekte güvenlik başlıkları, hız sınırı, korumalı sayfa yönlendirmesi
prisma/                schema, migrations, sql (tetikleyiciler), seed
scripts/               yedekleme, geri yükleme, depo kurulumu, zamanlanmış işler, test raporu
tests/                 unit, integration (acceptance, perf), e2e, perf
docs/                  teknik belgeler
```
