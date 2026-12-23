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
                        └── zamanlayıcı: POST /api/cron/jobs (10 dakikada bir)
```

**Barındırma:** Uygulama bir Docker kapsayıcısı olarak çalışır; Render, Railway, Fly.io ya da bir VPS
olabilir. Sunucusuz (serverless) platformlar önerilmez. Bu platformlarda istek gövdesi sınırı genellikle
birkaç MB'tır, uygulama ise 25 MB'a kadar eğitim materyali ve oyun zip'i kabul eder.

**Veritabanı:** Yönetilen PostgreSQL 17, otomatik yedekli ve TLS bağlantılı (ör. Neon, Supabase,
Render PostgreSQL). Bağlantı adresine `?sslmode=require` eklenir.

**Dosya deposu:** S3 uyumlu herhangi bir servis olur (Cloudflare R2, AWS S3, Backblaze B2). Üç kova da
**özel** kalabilir:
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
| `GITHUB_TOKEN` | isteğe bağlı | Başvuru puanlamasında GitHub API sınırını yükseltir (yalnızca okuma izni yeter) |
| `CLAMAV_HOST`, `CLAMAV_PORT` | isteğe bağlı | Virüs tarayıcı |
| `DEMO_PASSWORD` | yalnızca örnek veri yüklenirken | Demo hesapların şifresi |

Rastgele gizli değer üretmek için: `openssl rand -base64 48`. Gizli değerler barındırma servisinin
"environment / secrets" ayarına girilir. Depoya, imaja ya da istemci koduna girmez.

## Önerilen kurulum: Render + Neon + Cloudflare R2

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
   - barındırma servisinin kendi zamanlayıcısı, 10 dakikada bir:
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
