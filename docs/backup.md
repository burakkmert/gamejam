# Yedekleme ve geri yükleme

İki katman var:
1. **Barındırma servisinin otomatik yedeği.** Yönetilen PostgreSQL servisleri günlük yedek ve belirli bir
   ana geri dönme (point-in-time recovery) sunar. Canlıda açık olmalıdır.
2. **Uygulamanın kendi yedeği** (`npm run backup`). Veritabanını ve dosya deposunu birlikte, birbiriyle
   tutarlı olarak alır. Veritabanı servisinden bağımsızdır; başka bir sağlayıcıya taşımak için de kullanılır.

## Yedek alma

```bash
npm run backup                         # backups/<zaman>/ klasörüne
npm run backup -- --out /yedek/disk    # başka bir yere
npm run backup -- --skip-storage       # yalnızca veritabanı
```

Çıktı:

```
backups/2026-12-20T18-30-00Z/
  database.dump     pg_dump özel biçim, sıkıştırılmış; sahiplik ve izin bilgisi yok (--no-owner --no-acl)
  storage/<kova>/<anahtar>
  manifest.json     her dosyanın boyutu ve SHA-256 özeti, tablo başına satır sayısı
```

Gerekenler:
- `pg_dump` ve `pg_restore`, sunucuyla aynı ya da daha yeni sürüm (PostgreSQL 17);
- `DATABASE_URL` ve `S3_*` ortam değişkenleri.

### Canlı (Supabase) yedeği

Canlı veritabanı ve kovalar Supabase'tedir. Supabase'in kendi otomatik yedekleri plana bağlıdır (ücretsiz planda
indirilebilir günlük yedek ya da belirli ana geri dönme yoktur; panelde **Database → Backups** bölümünden
bakılır). Bu yüzden canlı için de uygulamanın kendi yedeği alınır. Komut yerel bilgisayarda çalışır; canlı
değerler `.env.canli` dosyasından okunur ve ekrana basılmaz. `pg_dump` doğrudan bağlantıyı (oturum havuzu,
`DIRECT_URL`) kullanır:

```bash
set -a; . ./.env.canli; set +a
YEDEK=../gamejam-yedek/$(date +%Y-%m-%d)                                 # depo dışına
DATABASE_URL="$DIRECT_URL" npm run backup -- --out "$YEDEK"
npm run restore -- "$YEDEK" --verify-only                               # hiçbir şey yazmaz
```

Yedek, canlıdaki bütün kişisel veriyi (e-posta adresleri, transkriptler) içerir: depo klasörünün dışında ve
erişimi kısıtlı bir yerde saklanır, paylaşılmaz. `pg_dump` 17 ya da daha yeni olmalıdır.

## Doğrulama ve geri yükleme

```bash
npm run restore -- backups/2026-12-20T18-30-00Z --verify-only     # hiçbir şey yazmaz
npm run restore -- backups/2026-12-20T18-30-00Z --confirm         # DATABASE_URL ve S3_* hedefine yükler
```

`restore` sırayla şunları yapar:
1. Her dosyanın özetini manifest ile karşılaştırır. Bozuk ya da değiştirilmiş yedeği reddeder.
2. Dökümün okunabildiğini denetler (`pg_restore --list`).
3. Veritabanını tek transaction içinde geri yükler. Var olan tablolar önce silinir; bu yüzden `--confirm`
   olmadan çalışmaz. Değiştirilemezlik tetikleyicileri de geri gelir.
4. Dosyaları aynı anahtarlarla depoya yükler.
5. Tablo satır sayılarını yedek anındakiyle karşılaştırır. Fark varsa hata verir.

Canlı veritabanının üzerine yüklemeden önce boş bir veritabanına yükleyip kontrol etmek önerilir:

```bash
createdb gamejam_kontrol
DATABASE_URL=postgresql://…/gamejam_kontrol npm run restore -- <klasör> --confirm --skip-storage
```

## Tatbikat

CI (`.github/workflows/ci.yml`, `e2e` işi) her gönderimde şu adımları çalıştırır:
1. örnek veriyle kurulmuş uygulamanın yedeğini alır (dosya deposu dâhil);
2. yedeği doğrular;
3. boş bir veritabanına geri yükler;
4. bütün tablolarda satır sayılarını karşılaştırır.

Yerelde aynı deneme 70 tablonun hepsini birebir geri getirdi. Bozulan bir bayt fark edilip reddedildi.

## Öneriler

| Konu | Öneri |
| --- | --- |
| Sıklık | Günlük, ayrıca her büyük işlemden önce (etkinlik arşivleme, migrasyon) |
| Saklama | 30 gün, sonra silinir ([data-retention.md](data-retention.md)) |
| Yer | Uygulamadan ayrı, erişimi kısıtlı ve şifreli bir depo (ör. ayrı hesapta bir kova, sunucu tarafı şifreleme açık) |
| Erişim | Yalnızca sistem yöneticisi. Yedek transkript ve öğrenci numarası içerir. |
| Depo | `backups/` klasörü `.gitignore` içindedir; yedek asla git deposuna ya da CI çıktısına konmaz |
| Deneme | Ayda bir boş veritabanına geri yükleme yapılır |
