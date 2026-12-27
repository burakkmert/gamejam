# Kurulum ve canlıya alma

## Yerel geliştirme

Gerekenler: Node.js 22 veya üstü, Docker.

```bash
cp .env.example .env
docker compose up -d          # db (5432), db-test (5433), storage (9000/9001), mailpit (1025/8025), clamav (3310)
npm install                   # Prisma istemcisi de üretilir
npx prisma migrate deploy
npm run storage:init
npm run db:seed
npm run dev
```

| Adres | Ne var |
| --- | --- |
| http://localhost:3000 | Uygulama |
| http://127.0.0.1:3000 | HTML5 oyunların ayrı kökeni (yerelde `GAMES_ORIGIN` boşsa otomatik) |
| http://localhost:8025 | Mailpit: uygulamanın gönderdiği e-postalar (`MAIL_UI_PORT` verildiyse o port; e-postalar kalıcı diskte tutulur) |
| http://localhost:9001 | Dosya deposu yönetim paneli |

ClamAV ilk açılışta virüs imzalarını indirir, hazır olması 1–3 dakika sürer. O sürede yüklemeler
"tarama yapılamadı" hatasıyla reddedilir. Şema değişikliği için `npm run db:migrate`, arka plan işlerini
elle çalıştırmak için `npm run jobs:run` kullanılır.

## Üretim mimarisi

```
                ┌──────────── uygulama.ornek.com ───────────┐
Tarayıcı ──HTTPS┤  Next.js kapsayıcısı (Dockerfile)         ├── PostgreSQL 17 (yönetilen, TLS)
                └──────────── oyun.ornek.com ───────────────┘── S3 uyumlu depo (3 özel kova)
                        ▲                                    └─ SMTP
                        └── zamanlayıcı: POST /api/cron/jobs (dakikada bir)
```

**Barındırma:** Önerilen yer Vercel'dir (Hobby, aşağıda adım adım). Vercel'de bir isteğin ve akışsız bir
yanıtın gövdesi en fazla 4,5 MB olabilir; uygulama bu yüzden büyük dosyaları kendi üzerinden geçirmez:
yüklemeler tarayıcıdan depoya doğrudan gider, indirmeler imzalı bağlantıyla depodan gelir, HTML5 oyun
dosyaları akış olarak gönderilir. Docker kapsayıcısı olarak Google Cloud Run, Render, Railway, Fly.io ya da
bir VPS de olur (aşağıda "Diğer kurulumlar").

**Veritabanı:** Yönetilen PostgreSQL, otomatik yedekli ve TLS bağlantılı (ör. Supabase, Neon,
Render PostgreSQL). Bağlantı adresine `?sslmode=require` eklenir; Supabase'de
`?uselibpqcompat=true&sslmode=require` (aşağıda).

**Dosya deposu:** S3 uyumlu herhangi bir servis olur (Supabase Storage, Cloudflare R2, AWS S3,
Backblaze B2). `S3_ENDPOINT` yol içerebilir (Supabase: `https://PROJE.storage.supabase.co/storage/v1/s3`).
Üç kova da **özel** kalır:
- tarayıcı dosyalara 5 dakikalık imzalı bağlantıyla erişir;
- yükleme tarayıcıdan **doğrudan** depoya, özel kovanın `tmp/` önekine yapılır (aşağıda "Doğrudan yükleme");
  dosya sunucuda denetimden geçmeden hiçbir yerde kullanılmaz;
- genel erişim gerekmez. CSP'nin `connect-src` kuralı yalnızca yükleme kökenine açılır.

**Doğrudan yükleme** (`lib/storage/direct-upload.ts`):
1. Tarayıcı `/api/yukleme/hazirla` adresinden kısa süreli imzalı bir yükleme adresi ister. Sunucu Origin'i,
   oturumu, etkinlikteki rolü (başvuruda etkinliğin yayında olmasını), alanı, beyan edilen boyutu, saatlik
   sınırı, bekleyen yükleme sayısını ve kotayı denetler; bir `PendingUpload` kaydı açar (15 dakika).
2. Tarayıcı dosyayı bu adrese PUT ile yükler (ilerleme çubuğu bu yüklemeyi gösterir).
3. Form, dosyanın yerine yalnızca yükleme kimliğiyle `/api/yukleme`'ye gider. Sunucu kaydın bu kişiye, bu
   forma ve bu alana ait olduğunu denetler, kaydı tek kullanımlık olarak siler, geçici dosyayı okur ve formun
   kendi işlemini çalıştırır: içerik imzası, gerçek boyut, tür, kota ve (varsa) virüs taraması burada yapılır,
   dosya kalıcı yerine yazılır. Geçici dosya her durumda silinir.
4. Zamanlanmış iş süresi dolan kayıtları ve kaydı olmayan 6 saatten eski `tmp/` dosyalarını siler.

İmzalı adres, `SUPABASE_URL` ve `SUPABASE_SECRET_KEY` verilmişse Supabase Storage'ın imzalı yükleme
adresidir (Supabase'in S3 arayüzü kova CORS ayarını desteklemez); verilmemişse S3 imzalı PUT adresidir
(yerelde RustFS).

**HTML5 oyunlar için ikinci adres:** Oyunlar güvenlik için uygulamadan ayrı bir kökende çalışır.
- Aynı kapsayıcıya ikinci bir alan adı bağlanır (ör. `oyun.ornek.com`) ve `GAMES_ORIGIN` bu adres yapılır.
- Ya da aynı imajdan ikinci bir servis çalıştırılır.
- `GAMES_ORIGIN` uygulama adresiyle aynıysa oyunlar hiç gösterilmez, bağlantı ve indirme seçenekleri kalır.

**E-posta:** Herhangi bir SMTP servisi (ör. Brevo, Resend, Mailgun). Gönderen alan adı için SPF ve DKIM
kaydı eklenmezse e-postalar spam klasörüne düşebilir.

**Virüs taraması:** `CLAMAV_HOST` verilirse her yükleme taranır. Yönetilen barındırmada ClamAV ayrı bir
kapsayıcı olarak çalıştırılır (`clamav/clamav-debian` imajı, en az 2 GB bellek). Verilmezse tarama
atlanır; içerik imzası, boyut ve uzantı denetimleri yine yapılır ([known-limitations.md](known-limitations.md)).

## Ortam değişkenleri

Hepsi başlangıçta doğrulanır (`src/lib/env-schema.ts`). Eksik ya da hatalıysa uygulama açılmaz.

| Değişken | Zorunlu | Açıklama |
| --- | --- | --- |
| `APP_URL` | evet | Uygulamanın https adresi. E-posta bağlantıları ve HSTS buna göre. |
| `DATABASE_URL` | evet | PostgreSQL adresi, `?sslmode=require` ile |
| `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | evet | Depo bağlantısı (R2 için bölge `auto`). Anahtar yalnızca bu kovalara yetkili olmalı. |
| `S3_BUCKET_PUBLIC`, `S3_BUCKET_PRIVATE`, `S3_BUCKET_GAMES` | evet | Üç ayrı kova |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | sonradan | E-posta. `SMTP_HOST` ya da `MAIL_FROM` boşsa site yine açılır; e-postalar kuyrukta deneme hakkı harcamadan bekler ve ekranda "e-posta gönderimi henüz açılmadı" yazar. Girilip site yeniden yayınlanınca gönderilir; bağlantısının süresi dolmuş olanlar (doğrulama 24 saat, şifre sıfırlama 1 saat, kabul davetinin son günü) gönderilmez, kişi yenisini ister. `SMTP_PORT` boşsa 587. Durum ve "Test maili gönder": Yönetim → E-posta durumu (`/yonetim/eposta`, yalnızca sistem yöneticisi; şifre gösterilmez). |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Vercel'de evet | Tarayıcıdan depoya doğrudan yükleme için imzalı adres üretir (`https://PROJE.supabase.co` ve `sb_secret_…` anahtarı). Yalnızca sunucuda kullanılır. |
| `QR_SECRET` | canlıda evet | Yoklama QR imzası, en az 32 rastgele karakter |
| `GAME_TOKEN_SECRET` | canlıda evet | Oyun dosyası bağlantısı imzası, en az 32 rastgele karakter |
| `GAMES_ORIGIN` | önerilir | HTML5 oyunların ayrı adresi |
| `CRON_SECRET` | önerilir | Zamanlanmış işleri tetikleyen anahtar. Yoksa `/api/cron/jobs` kapalıdır. |
| `BACKGROUND_JOBS` | Vercel'de boş, Cloud Run'da `cron` | Boşsa e-postalar ve GitHub özeti cevaptan hemen sonra işlenir. `cron` ise yalnızca zamanlanmış işte işlenir (cevaptan sonra işlemci verilmeyen ortamlar için). Davet, rol isteği ve doğrulama e-postaları da kuyrukta bekler; zamanlayıcı dakikada bir çalışmalıdır. |
| `DB_POOL_MAX` | isteğe bağlı | Bir kopyanın açacağı en çok veritabanı bağlantısı. Boşsa Vercel'de 3 (boştaki bağlantı 5 sn sonra kapanır, `attachDatabasePool`), başka yerde sürücünün varsayılanı (10). |
| `GITHUB_TOKEN` | isteğe bağlı | Başvuru puanlamasında GitHub API sınırını yükseltir (yalnızca okuma izni yeter) |
| `CLAMAV_HOST`, `CLAMAV_PORT` | isteğe bağlı | Virüs tarayıcı. Vercel'de çalışmaz, boş kalır (tarama kapalı). |
| `DEMO_PASSWORD` | yalnızca örnek veri yüklenirken | Demo hesapların şifresi. Veritabanı yerel değilse (localhost / 127.0.0.1 dışında) boş ya da README'deki varsayılan şifre olamaz: `npm run db:seed` hiçbir şey yazmadan durur ve nedenini söyler. |

Rastgele gizli değer üretmek için: `openssl rand -base64 48`. Gizli değerler barındırma servisinin
"environment / secrets" ayarına girilir. Depoya, imaja ya da istemci koduna girmez.

## Önerilen kurulum: Vercel (Hobby) + Supabase

Uygulama Vercel'de (`fra1`, Frankfurt), veritabanı ve dosyalar Supabase'te (PostgreSQL + Storage). Sınırlar
Vercel ve Supabase'in resmi belgelerinden alınmıştır (Aralık 2026); değişebilir:

| Sınır | Değer | Uygulamadaki karşılığı |
| --- | --- | --- |
| Vercel istek gövdesi | 4,5 MB | Yüklemeler tarayıcıdan depoya doğrudan (yukarıda "Doğrudan yükleme") |
| Vercel yanıt gövdesi | 4,5 MB, akışlı yanıtlarda sınır yok | İndirmeler imzalı bağlantıya yönlenir; oyun dosyaları akış olarak gönderilir |
| Vercel Hobby fonksiyon süresi | en çok 300 sn | Zamanlanmış iş ve e-postalar bunun içinde biter |
| Vercel Hobby cron | günde bir kez | Kullanılmaz; Supabase pg_cron dakikada bir çağırır |
| Vercel Hobby bölge | tek bölge | `vercel.json`: `"regions": ["fra1"]` |
| Supabase Free dosya boyutu | 50 MB | Uygulamanın en büyük dosyası 25 MB; kovalarda sınır 25 MB |
| Supabase Free | 500 MB veritabanı, 1 GB depo, 1 hafta işlem olmazsa proje durur | Zamanlayıcı her dakika istek attığı için proje durmaz |

Depodaki dosyalar:

| Dosya | Ne yapar |
| --- | --- |
| `vercel.json` | Bölge `fra1`; yalnızca `main` dalı otomatik yayınlanır (`git.deploymentEnabled`), önizleme yayını açılmaz |
| `next.config.ts` | `outputFileTracingIncludes`: sertifika ve rapor PDF'lerinin yazı tipleri (`assets/fonts/DejaVuSans*.ttf`) fonksiyon paketine girer |
| `supabase/setup.sql` | Üç özel kova (25 MB sınır) ve tabloların Supabase'in herkese açık API'sinden kapatılması |
| `supabase/cron.sql` | pg_cron + pg_net: dakikada bir `POST /api/cron/jobs`; adres ve anahtar Vault'tan okunur |
| `scripts/create-admin.ts` | İlk sistem yöneticisi (`npm run admin:create`) |
| `scripts/demo-password.ts` | Canlıdaki demo hesapların şifresini değiştirme (`npm run demo:password`) |

Vercel uyumu kodda: istemci IP'si Vercel'de `X-Vercel-Forwarded-For`'dan okunur (Vercel `X-Forwarded-For`'u
kendisi yazar); veritabanı havuzu küçük tutulur ve `attachDatabasePool` ile askıya alınmadan önce boştaki
bağlantılar kapanır; `BACKGROUND_JOBS` boş kalır, e-postalar cevaptan sonra gider (`after()`, Vercel'de
`waitUntil`).

### 1. Supabase

1. Proje açın, bölge **Central EU (Frankfurt)**.
2. **Connect** düğmesi → **Transaction pooler** adresi (port 6543): `DATABASE_URL`. Sonuna
   `?uselibpqcompat=true&sslmode=require` eklenir. Aynı penceredeki **Session pooler** adresi (port 5432)
   migrasyon ve örnek veri içindir: `DIRECT_URL` (yalnızca yerel `.env.canli`'de, Vercel'e girmez).
3. **Storage → S3 Configuration** (`/project/_/storage/s3`): uç nokta (`S3_ENDPOINT`), bölge (`S3_REGION`),
   **New access key** ile `S3_ACCESS_KEY` ve `S3_SECRET_KEY`.
4. **Settings → API Keys** (`/project/_/settings/api-keys`): **Secret keys** altındaki `sb_secret_…` anahtar
   (`SUPABASE_SECRET_KEY`); proje adresi `https://PROJE.supabase.co` (`SUPABASE_URL`).

### 2. Ortam dosyası: `.env.canli`

Depo kökünde, `.gitignore` kapsamında (`.env*`). Adı bilerek `.env.production.local` değildir: Next.js o dosyayı
yerelde `next build` / `next start` (uçtan uca testler dahil) sırasında kendiliğinden yükler ve yerel sunucu canlının
anahtarlarıyla çalışırdı (ör. dosyalar canlı Supabase'e yüklenirdi). `.env.canli`'yi Next yüklemez. Canlı adresler yanlışlıkla bu adlardan birine yazılırsa testler başlamadan durur (`tests/guard/local-only.ts`).
`QR_SECRET`, `GAME_TOKEN_SECRET`, `CRON_SECRET` ve
`DEMO_PASSWORD` rastgele üretilir (`openssl rand -base64 48`). SMTP alanları boş kalabilir.

### 3. Veritabanı, kovalar, örnek veri

```bash
set -a; . ./.env.canli; set +a      # değerler ekrana basılmaz
DATABASE_URL="$DIRECT_URL" npx prisma migrate deploy
psql "$DIRECT_URL" -f supabase/setup.sql       # ya da SQL Editor
DATABASE_URL="$DIRECT_URL" npm run db:seed      # DEMO_PASSWORD ile; varsayılan şifreyle yazmaz
DATABASE_URL="$DIRECT_URL" npm run admin:create -- --env .env.canli
```

**Demo şifresini değiştirme:** `npm run demo:password -- --env .env.canli`. Yeni şifreyi terminalde gizli olarak
iki kez sorar (en az 10 karakter, harf ve rakam; README'deki varsayılan şifre, boşluk, tırnak, ters bölü, dolar ve
ters tırnak kabul edilmez), veritabanının sunucu adını ve değişecek hesap sayısını gösterip "evet" onayı ister. Yalnızca örnek verinin
açtığı hesapların (`prisma/seed-accounts.ts`) şifresini değiştirir ve açık oturumlarını kapatır; gerçek yönetici
hesabına ve başka hiçbir hesaba dokunmaz. `yeni@gamejam.local` ilk girişte yine şifre değiştirmek zorundadır.
Ardından `.env.canli`'deki `DEMO_PASSWORD`'ü günceller. Şifre ekrana, loga ve denetim kaydına yazılmaz.

Tabloların herkese açık API'den okunamadığını deneyin (cevap `[]` ya da 401/42501 olmalı, satır gelmemeli):
`curl "$SUPABASE_URL/rest/v1/User?select=id&limit=1" -H "apikey: <publishable anahtar>"`.

### 4. Vercel

```bash
npx vercel login                       # tarayıcıda giriş
npx vercel link                        # proje oluşturulur ve klasöre bağlanır
npx vercel git connect                 # GitHub deposuna bağlanır
npx vercel env add NAME production < dosya   # her değişken, yalnızca Production
npx vercel deploy --prod
```

Değişkenler **yalnızca Production** ortamına eklenir; Preview'a hiçbir değer girilmez ve `vercel.json`
önizleme yayınlarını kapatır. Böylece önizleme yayınları canlı veritabanına bağlanamaz.

**HTML5 oyun adresi:** Oyunlar ana siteden ayrı bir `vercel.app` adresinde çalışır (`GAMES_ORIGIN`, ör.
`https://gamejam-oyun.vercel.app`). Aynı projeye ikinci alan adı olarak eklenir (Settings → Domains). Bu adreste
yalnızca `/oyun-dosyasi/…` sunulur; ana sitenin sayfaları, formları ve API'si 404 döner (`proxy.ts`), oturum
çerezi oraya gitmez (`vercel.app` herkese açık son ek listesindedir, alt alan adları çerez paylaşamaz).

### 5. Zamanlayıcı (Supabase pg_cron)

Vercel Hobby'de cron günde bir kez çalışabildiği için `/api/cron/jobs` Supabase'ten dakikada bir çağrılır.
GitHub'daki "Zamanlanmış işler" iş akışının otomatik zamanlaması kapalıdır (yalnızca elle çalışır), iki
zamanlayıcı birlikte çalışmaz. SQL Editor'de, değerleri kendiniz yapıştırarak bir kez:

```sql
select vault.create_secret('<CRON_SECRET>', 'gamejam_cron_secret', 'Game Jam /api/cron/jobs anahtarı');
select vault.create_secret('https://<uygulama>.vercel.app/api/cron/jobs', 'gamejam_cron_url', 'Game Jam iş adresi');
```

sonra `supabase/cron.sql`. Denetim: `select * from cron.job_run_details order by start_time desc limit 5;` ve
`select status_code, error_msg from net._http_response order by created desc limit 5;` (200 beklenir).
pg_net isteği gönderilene kadar başlıklar `net.http_request_queue` tablosunda düz metin durur; veritabanı
şifresi yalnızca yöneticide olmalıdır.

### 6. Virüs taraması

ClamAV Vercel'de çalışmaz (sürekli çalışan bir süreç ve en az 2 GB bellek ister). `CLAMAV_HOST` boştur,
**tarama kapalıdır**; içerik imzası, boyut, tür, kota ve zip denetimleri yapılır
([known-limitations.md](known-limitations.md)).

### 7. E-postayı sonradan açma (Gmail uygulama şifresiyle)

1. Gmail hesabında 2 adımlı doğrulamayı açın; Google Hesabı → Güvenlik → **Uygulama şifreleri**'nden yeni bir
   şifre oluşturun (16 karakter).
2. Vercel → Project → Settings → Environment Variables, yalnızca Production: `SMTP_HOST=smtp.gmail.com`,
   `SMTP_PORT=587`, `SMTP_USER=<gmail adresi>`, `SMTP_PASS=<uygulama şifresi>`,
   `MAIL_FROM=Game Jam <gmail adresi>`.
3. Deployments → son yayın → **Redeploy**. Yönetim → E-posta durumu'nda "Açık" görünür; **Test maili gönder**.
   Bekleyen e-postalar ilk zamanlanmış işte gider; süresi dolmuş bağlantılar gönderilmez.
Gmail günde gönderim sınırı koyar; çok sayıda e-posta için bir e-posta servisi (Brevo, Resend) daha uygundur.

**Spam'e düşmemesi için:** `MAIL_FROM`'daki adres `SMTP_USER` ile aynı kalmalıdır (Gmail başka adresle gönderilen
e-postayı şüpheli bulur). Her e-postanın konusunda "Game Jam Platformu" geçer; metnin sonunda kimin, hangi siteden
ve neden gönderdiği yazar; bağlantılar tam adresiyle görünür ve HTML sürümü düz metinden üretildiği için iki sürüm
aynıdır (`src/lib/mail/compose.ts`). İlk e-postalar yine de spam'e düşebilir: alıcı "Spam değil" dediğinde Gmail
sonrakileri gelen kutusuna alır. Doğrulama ve şifre sıfırlama ekranları kişiye spam klasörüne bakmasını ve birden
fazla e-posta geldiyse en sonuncusundaki bağlantıyı kullanmasını söyler; doğrulama ekranı gönderen adresi gösterir.

## Diğer kurulum: Google Cloud Run + Supabase

Bir imaj, iki Cloud Run servisi: `gamejam` (uygulama) ve `gamejam-oyun` (HTML5 oyunların ayrı kökeni,
`GAMES_ORIGIN`). Veritabanı ve dosyalar Supabase'te (PostgreSQL + Storage'ın S3 arayüzü). Bölge
`europe-west1`. Depodaki dosyalar:

| Dosya | Ne yapar |
| --- | --- |
| `cloudbuild.yaml` | İmajı Cloud Build ile derler (`APP_URL` derleme argümanı) ve `europe-west1-docker.pkg.dev/PROJE/gamejam/site:ETIKET` olarak gönderir |
| `.gcloudignore` | Cloud Build'e gönderilmeyenler: `.env*`, `.git`, `node_modules`, `.next` |
| `scripts/gcp-yayin.sh` | Cloud Shell'de derler, iki servisi yayınlar, `/api/health` denetler, son iki imaj dışındakileri siler |

### 1. Supabase

1. Yeni proje açın (bölge Avrupa, ör. Frankfurt).
2. **Veritabanı adresi:** Project Settings → Database → Connection string → **Session pooler**
   (Cloud Run IPv4 kullanır; doğrudan bağlantı adresi IPv6'dır). Adresin sonu mutlaka
   **`?uselibpqcompat=true&sslmode=require`** olmalı. `pg` sürücüsü tek başına `sslmode=require` görünce
   sertifikayı tam doğrular ve Supabase'in sertifikasında bağlantı kurulamaz; `uselibpqcompat=true`
   bağlantıyı psql gibi şifreli kurar.
3. **Depo:** Storage'da üç **özel** kova açın (ör. `gamejam-public`, `gamejam-private`, `gamejam-games`).
   Storage → S3 Configuration'dan uç nokta (`https://PROJE.storage.supabase.co/storage/v1/s3`), bölge ve
   bir erişim anahtarı alın. İstemci yol biçimini kullanır ve sağlama toplamını yalnızca gerektiğinde
   hesaplar (`src/lib/storage/s3-config.ts`); Supabase ile ek ayar gerekmez.

### 2. Google Cloud (bir kez)

Cloud Shell'de:

```bash
gcloud config set project PROJE_KIMLIGI
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com cloudscheduler.googleapis.com
gcloud artifacts repositories create gamejam --repository-format=docker --location=europe-west1
git clone https://github.com/burakkmert/gamejam.git && cd gamejam
```

Servis adresleri proje numarasından bellidir:
`https://gamejam-PROJE_NUMARASI.europe-west1.run.app` ve `https://gamejam-oyun-PROJE_NUMARASI.europe-west1.run.app`
(`gcloud projects describe PROJE_KIMLIGI --format='value(projectNumber)'`). İlk yayından sonra
`gcloud run services describe gamejam --region europe-west1 --format='value(status.url)'` ile doğrulayın.

### 3. Ortam dosyası: `~/gamejam-env.yaml`

Cloud Shell'de ev klasörüne (depoya değil) yazılır. Her değer tırnak içinde. Betik, dosyada `DOLDUR`
kaldıysa durur; dosyanın içeriğini ekrana basmaz.

```yaml
APP_URL: "https://gamejam-PROJE_NUMARASI.europe-west1.run.app"
GAMES_ORIGIN: "https://gamejam-oyun-PROJE_NUMARASI.europe-west1.run.app"
DATABASE_URL: "postgresql://postgres.PROJE:DOLDUR@aws-0-eu-central-1.pooler.supabase.com:5432/postgres?uselibpqcompat=true&sslmode=require"
DB_POOL_MAX: "5"
BACKGROUND_JOBS: "cron"
S3_ENDPOINT: "https://PROJE.storage.supabase.co/storage/v1/s3"
S3_REGION: "eu-central-1"
S3_ACCESS_KEY: "DOLDUR"
S3_SECRET_KEY: "DOLDUR"
S3_BUCKET_PUBLIC: "gamejam-public"
S3_BUCKET_PRIVATE: "gamejam-private"
S3_BUCKET_GAMES: "gamejam-games"
SMTP_HOST: "DOLDUR"
SMTP_PORT: "587"
SMTP_USER: "DOLDUR"
SMTP_PASS: "DOLDUR"
MAIL_FROM: "Game Jam <DOLDUR>"
CRON_SECRET: "DOLDUR"        # openssl rand -base64 48
QR_SECRET: "DOLDUR"          # openssl rand -base64 48
GAME_TOKEN_SECRET: "DOLDUR"  # openssl rand -base64 48
```

`chmod 600 ~/gamejam-env.yaml` ile yalnızca size okunur yapın. ClamAV Cloud Run'da çalıştırılmaz
(`CLAMAV_HOST` boş; [known-limitations.md](known-limitations.md)).

### 4. Yayın

```bash
bash scripts/gcp-yayin.sh
```

Betik `set -euo pipefail` ile çalışır: imajı commit kimliğiyle etiketleyip derler, `gamejam` ve
`gamejam-oyun` servislerini aynı imajla `--region europe-west1 --port 3000 --memory 1Gi --cpu 1
--min-instances 0 --max-instances 1 --timeout 300 --allow-unauthenticated --env-vars-file ~/gamejam-env.yaml`
ayarlarıyla yayınlar, iki adresin `/api/health` yanıtını bekleyip yazar ve eski imajları siler.
Kapsayıcı açılırken bekleyen migrasyonları uygular. Güncelleme için `git pull` ve aynı komut.

### 5. İlk kurulum ve zamanlayıcı

Kovalar Supabase'te açıldığı için `storage:init` gerekmez. Örnek veri isteniyorsa Cloud Shell'de,
**rastgele** bir `DEMO_PASSWORD` ile (varsayılan şifreyle uzak veritabanına yazılmaz):

```bash
npm ci
DATABASE_URL='…' DEMO_PASSWORD="$(openssl rand -base64 18)" npm run db:seed
```

Zamanlanmış işler dakikada bir (`BACKGROUND_JOBS=cron` ile e-postalar ancak böyle gider). Üst üste
binen çalıştırmalar bir e-postayı, hatırlatmayı ya da daveti iki kez göndermez
(`tests/integration/scheduled-jobs.test.ts`):

```bash
gcloud scheduler jobs create http gamejam-isler --location europe-west1 --schedule "* * * * *" \
  --uri "https://gamejam-PROJE_NUMARASI.europe-west1.run.app/api/cron/jobs" --http-method POST \
  --headers "Authorization=Bearer $(sed -n 's/^CRON_SECRET: *"\(.*\)".*/\1/p' ~/gamejam-env.yaml)" --attempt-deadline 300s
```

## Diğer kurulum: Render + Neon + Cloudflare R2

Depodaki `render.yaml` iki servisi birlikte kurar: uygulama ve aynı imajdan oyun adresi. İkisi aynı
ortam değişkeni grubunu kullanır; `QR_SECRET`, `GAME_TOKEN_SECRET` ve `CRON_SECRET` Render tarafından
rastgele üretilir. Veritabanı Neon'da (PostgreSQL 17), dosyalar Cloudflare R2'de durur. Ücretsiz planda
servis 15 dakika istek almazsa uyur; sonraki ilk açılış yaklaşık bir dakika sürer. Sunumdan önce adresi
bir kez açmak yeterlidir.

## Docker kurulumlarında canlıya alma adımları

Vercel kurulumu yukarıda adım adım anlatıldı. Bu bölüm Docker kapsayıcısıyla (Cloud Run, Render, VPS)
kurulum içindir.

1. **Veritabanını** oluşturun ve bağlantı adresini alın.
2. **Depoda** üç kova ve yalnızca bu kovalara yetkili bir erişim anahtarı oluşturun.
3. **Uygulamayı** Dockerfile ile yayına alın:
   - derleme argümanı `APP_URL=https://…` verilir;
   - ortam değişkenleri yukarıdaki tablodan girilir;
   - sağlık kontrolü adresi `/api/health`.

   Kapsayıcı her açılışta bekleyen migrasyonları uygular (`prisma migrate deploy`).
4. **İlk kurulumda** bir kez çalıştırın (barındırma servisinin "shell" ya da "one-off job" özelliğiyle):
   ```bash
   npm run storage:init                      # kovalar yoksa oluşturur
   DEMO_PASSWORD='…' npm run db:seed          # demo hesaplar ve üç örnek etkinlik
   ```
5. **Alan adlarını** bağlayın: `APP_URL` ve `GAMES_ORIGIN` adresleri. Sertifika barındırma servisinden otomatik alınır (HTTPS).
6. **Zamanlanmış işleri** kurun. İki yol var:
   - Supabase pg_cron + pg_net (Vercel kurulumu, `supabase/cron.sql`);
   - depodaki `Zamanlanmış işler` iş akışı (`.github/workflows/zamanlanmis-isler.yml`) yalnızca elle
     çalışır (otomatik zamanlaması kapalı); GitHub depo ayarlarında `APP_URL` ve `CRON_SECRET` gerekir;
   - barındırma servisinin kendi zamanlayıcısı (Cloud Run'da Cloud Scheduler, dakikada bir):
     `curl -X POST -H "Authorization: Bearer $CRON_SECRET" $APP_URL/api/cron/jobs`.
7. **Yedeği** planlayın ([backup.md](backup.md)).

## Yayın sonrası kontrol listesi

- [ ] `https://…/api/health` → `{"status":"ok","database":"ok"}`
- [ ] http adresi https'e yönleniyor; yanıtta `Strict-Transport-Security` ve `Content-Security-Policy` var
- [ ] Demo hesaplarla giriş: yönetici, organizatör, eğitmen, jüri, katılımcı
- [ ] Kayıt → doğrulama e-postası geliyor (zamanlanmış iş çalışıyor)
- [ ] Başvuru sırasında transkript yükleniyor; organizatör açabiliyor, başka öğrenci açamıyor (404)
- [ ] HTML5 oyun `GAMES_ORIGIN` adresinde açılıyor
- [ ] Arşiv sayfasındaki fotoğraflar görünüyor (CSP depo kökenine izin veriyor)
- [ ] `npm run backup` ve `npm run restore -- <klasör> --verify-only` çalışıyor
- [ ] Depoda gizli değer yok: CI `security` işi yeşil

## Güncelleme

`main` dalına gönderilen her değişiklik CI'dan geçer: lint, tip, birim, entegrasyon, uçtan uca,
güvenlik taraması. Vercel yalnızca `main` dalını yayına alır (`vercel.json`); diğer dallar yayınlanmaz.

**Migrasyon Vercel'de otomatik uygulanmaz** (derleme yalnızca `next build`). Yeni migrasyon içeren bir değişiklik
`main`'e birleştirilmeden önce canlı veritabanına uygulanır, sonra birleştirilir:

```bash
set -a; . ./.env.canli; set +a
DATABASE_URL="$DIRECT_URL" npx prisma migrate deploy
```

Docker kurulumlarında kapsayıcı açılırken bekleyen migrasyonları kendisi uygular. Geri dönülemez bir şema
değişikliğinden önce yedek alınır ([backup.md](backup.md)).
