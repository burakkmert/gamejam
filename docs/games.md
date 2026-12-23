# Oyun teslimi ve yayınlama (madde 12)

## Oyun kaydı

Takım üyesi, takım çalışma alanındaki **Oyun teslimi** sayfasından (`/etkinlik/[slug]/takim/[teamId]/oyun`) şunları girer:

- ad, açıklama, tür, motor, teknolojiler,
- kapak görseli ve en fazla 6 ekran görüntüsü,
- tanıtım videosu, GitHub deposu, indirme bağlantısı,
- oynanış talimatları,
- üyeler ve görevleri.

Oyunun kalıcı adresi (`/oyunlar/[slug]`) ilk kayıtta addan üretilir ve sonra değişmez.

## Sürümler (kabul testi 13)

- Her yükleme yeni bir `GameVersion` oluşturur. Sürüm türleri:
  - **HTML5 zip**,
  - **indirme bağlantısı** (masaüstü oyunlar için).
- Teslim zamanı sunucu saatiyle kaydedilir ve sürüm geçmişinde görünür.
- Sürüm numarası oyun satırı kilitlenerek verilir; aynı anda iki yükleme aynı numarayı alamaz.
- Teslim penceresi yarışma başlangıcından son tarihe kadardır. Son tarih, organizatör uzattıysa uzatılmış tarihtir.
- Pencere dışında yeni sürüm ve oyun bilgisi değişikliği sunucuda reddedilir. Kontrol iki kez yapılır: işlemin başında ve kilit altında sürüm yazılmadan hemen önce.
- Sürümler değiştirilemez ve silinemez. Bunu veritabanı tetikleyicisi zorlar (`prisma/sql/game-immutable.sql`).

## Kesinleştirme

- Takım jüriye gidecek sürümü seçer; oyun **kesinleşir**.
- Kesinleşmiş oyuna yeni sürüm eklenemez, bilgileri değiştirilemez, seçilen sürüm değiştirilemez. Bunu hem kod hem veritabanı tetikleyicisi zorlar.
- Takım süre dolmadan kesinleştirmezse, son tarihten önce yüklenen en son sürüm jüriye gider.

## Yayın

- Organizatör **Teslimler** sekmesinden oyunu yayınlar.
- Kesinleşmemiş bir oyun ancak teslim süresi dolduktan sonra yayınlanabilir.
- Yayınlanan oyun `/oyunlar` listesinde ve kalıcı oyun sayfasında görünür.
- **Teslimler** sekmesi şunları gösterir: kim teslim etti, kaç sürüm var, son teslim zamanı ve hangi sürüm jüriye gidiyor. Teslim etmeyen takımlar ayrıca listelenir.

## HTML5 oyunların güvenliği (kabul testi 23)

**Zip kontrolleri** (`src/modules/games/html5.ts`, birim testli):

- en fazla 25 MB yükleme, 1000 dosya; açılmış hâlde tek dosya en fazla 50 MB, toplam en fazla 150 MB,
- sıkıştırma oranı 100'ü aşarsa reddedilir (zip bombası),
- `../`, mutlak yol, ters bölü ve sürücü harfi içeren yollar reddedilir,
- `exe`, `dll`, `sh`, `php` gibi dosyalar reddedilir,
- kökte (ya da tek bir klasörün kökünde) `index.html` olmalı,
- dosyalar açıldıktan sonra gerçek boyutun zip başlığındakiyle aynı olduğu kontrol edilir.

**Ayrı depolama:** Zip, uygulamanın dosyalarından ayrı bir kovaya (`S3_BUCKET_GAMES`) tahmin edilemez bir ön ekle (`games/<uuid>/...`) açılır.

**Ayrı adres:** Oyun dosyaları yalnızca `GAMES_ORIGIN` adresinden sunulur (canlıda ör. `https://games.ornek.com`, yerelde `http://127.0.0.1:3000`). Uygulamanın kendi adresinden istenirse 404 döner. Tarayıcı iki adresi ayrı köken sayar: uygulamanın çerezleri oraya gönderilmez.

**Sandbox:** Sayfada `<iframe sandbox="allow-scripts">` ile gösterilir. `allow-same-origin` olmadığı için oyun opak bir kökende çalışır. Bu yüzden:

- çerezlere, `localStorage`'a ve üst sayfaya erişemez,
- üst sayfayı yönlendiremez,
- form gönderemez.

**Cevap başlıkları:**

- `Content-Security-Policy: sandbox allow-scripts; frame-ancestors <uygulama>`: dosya doğrudan açılsa bile sandbox uygulanır; oyun başka sitelere gömülemez.
- `X-Content-Type-Options: nosniff`.

**Erişim:** Oyun adresine çerez gitmediği için kimin oynayabileceğine ana uygulama karar verir ve 2 saat geçerli, HMAC imzalı bir bağlantı üretir (`/oyun-dosyasi/<token>/index.html`). Token yolun parçası olduğu için oyunun göreli bağlantıları da aynı token'la çalışır. Bağlantıyı alabilenler:

- takım üyeleri ve organizatör (önizleme),
- herkes (yayınlanmış oyunun jüriye giden sürümü için).

**Sunucuda çalıştırma yok:** Oyun dosyaları sunucuda asla çalıştırılmaz; yalnızca bayt olarak gönderilir.

## Ortam değişkenleri

| Değişken | Açıklama |
| --- | --- |
| `S3_BUCKET_GAMES` | Oyun kovası (varsayılan `gamejam-games`; `npm run storage:init` oluşturur) |
| `GAMES_ORIGIN` | Oyunların sunulduğu ayrı adres; uygulama adresinden farklı olmalı |
| `GAME_TOKEN_SECRET` | Oyun bağlantılarını imzalayan anahtar (canlıda zorunlu) |
