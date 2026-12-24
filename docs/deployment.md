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
| http://localhost:8025 | Mailpit: uygulamanın gönderdiği e-postalar |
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

**Barındırma:** Uygulama bir Docker kapsayıcısı olarak çalışır. Önerilen yer Google Cloud Run'dır
(aşağıda adım adım); Render, Railway, Fly.io ya da bir VPS de olur. İstek gövdesi sınırı birkaç MB olan
sunucusuz fonksiyon platformları uygun değildir: uygulama 25 MB'a kadar eğitim materyali ve oyun zip'i
kabul eder (Cloud Run'ın sınırı 32 MB'tır, yeterlidir).

**Veritabanı:** Yönetilen PostgreSQL, otomatik yedekli ve TLS bağlantılı (ör. Supabase, Neon,
Render PostgreSQL). Bağlantı adresine `?sslmode=require` eklenir; Supabase'de
`?uselibpqcompat=true&sslmode=require` (aşağıda).

**Dosya deposu:** S3 uyumlu herhangi bir servis olur (Supabase Storage, Cloudflare R2, AWS S3,
Backblaze B2). `S3_ENDPOINT` yol içerebilir (Supabase: `https://PROJE.storage.supabase.co/storage/v1/s3`).
Üç kova da **özel** kalabilir:
- tarayıcı dosyalara 5 dakikalık imzalı bağlantıyla erişir;
- yükleme uygulama sunucusu üzerinden yapılır, kovaya doğrudan yazılmaz;
- bu yüzden genel erişim ve CORS ayarı gerekmez.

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
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | evet | E-posta |
| `QR_SECRET` | canlıda evet | Yoklama QR imzası, en az 32 rastgele karakter |
| `GAME_TOKEN_SECRET` | canlıda evet | Oyun dosyası bağlantısı imzası, en az 32 rastgele karakter |
| `GAMES_ORIGIN` | önerilir | HTML5 oyunların ayrı adresi |
| `CRON_SECRET` | önerilir | Zamanlanmış işleri tetikleyen anahtar. Yoksa `/api/cron/jobs` kapalıdır. |
| `BACKGROUND_JOBS` | Cloud Run'da `cron` | Boşsa e-postalar ve GitHub özeti cevaptan hemen sonra işlenir. `cron` ise yalnızca zamanlanmış işte işlenir (cevaptan sonra işlemci verilmeyen ortamlar için). Davet, rol isteği ve doğrulama e-postaları da kuyrukta bekler; zamanlayıcı dakikada bir çalışmalıdır. |
| `DB_POOL_MAX` | isteğe bağlı | Bir kopyanın açacağı en çok veritabanı bağlantısı. Boşsa sürücünün varsayılanı (10). Supabase'in bağlantı sınırı küçükse 3–5 verilir. |
| `GITHUB_TOKEN` | isteğe bağlı | Başvuru puanlamasında GitHub API sınırını yükseltir (yalnızca okuma izni yeter) |
| `CLAMAV_HOST`, `CLAMAV_PORT` | isteğe bağlı | Virüs tarayıcı |
| `DEMO_PASSWORD` | yalnızca örnek veri yüklenirken | Demo hesapların şifresi. Veritabanı yerel değilse (localhost / 127.0.0.1 dışında) boş ya da README'deki varsayılan şifre olamaz: `npm run db:seed` hiçbir şey yazmadan durur ve nedenini söyler. |

Rastgele gizli değer üretmek için: `openssl rand -base64 48`. Gizli değerler barındırma servisinin
"environment / secrets" ayarına girilir. Depoya, imaja ya da istemci koduna girmez.

## Önerilen kurulum: Google Cloud Run + Supabase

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

## Canlıya alma adımları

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
   - Depodaki `Zamanlanmış işler` iş akışı (`.github/workflows/zamanlanmis-isler.yml`): GitHub depo
     ayarlarında `APP_URL` ve `CRON_SECRET` gizli değerlerini tanımlamanız yeterli;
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
güvenlik taraması. Barındırma servisi `main` dalını otomatik yayına alacak şekilde bağlanır. Yeni
migrasyon kapsayıcı açılırken uygulanır. Geri dönülemez bir şema değişikliğinden önce yedek alınır.
