# Game Jam süreci (madde 11)

Zamana bağlı bütün kararlar **sunucu saatiyle** verilir. İstemcinin saati yalnızca geri sayımı göstermek için kullanılır.

## Tema (kabul testi 11)

- Organizatör **Game Jam** sekmesinden temayı ve açıklanma zamanını (`revealAt`) girer.
- Açıklanma zamanından önce tema hiçbir yerden dönmez: sayfalar, `GET /api/etkinlik/[slug]/tema` ve e-postalar.
  - Kural `themeForViewer` içindedir.
  - Açıklanmamış temada cevapta başlık ve açıklama alanları `null` olur.
  - Yalnızca `jam.manage` izni olan organizatör önceden görür.
- Zamanı gelince tema kendiliğinden görünür; ayrıca bir işlem gerekmez.
- Zamanlanmış iş (`/api/cron/jobs`, yerelde `npm run jobs:run`) açıklanan temayı katılımcılara e-postayla bildirir. Koşullu güncelleme sayesinde e-posta bir kez gider.

## Süre ve uzatma

- Teslim son tarihi = yarışma aşamasının bitişi; organizatör uzattıysa uzatılmış tarih.
- Uzatma yalnızca ileriye yapılır, gerekçe zorunludur ve denetim kaydına yazılır.
- `/etkinlik/[slug]/jam` sayfası şunları gösterir:
  - tema ya da temanın açıklanmasına kalan süre,
  - teslime kalan süre,
  - yarışma kuralları.

## Destek talebi

1. Takım üyesi takım alanından talep açar.
2. Eğitmen ya da yardımcı eğitmen `/etkinlik/[slug]/destek` sayfasından talebi **üstlenir**. Üstlenme koşullu güncellemeyle yapılır; aynı anda iki kişi üstlenemez.
3. Talebi üstlenen kişi (ya da organizatör) çözümü yazarak kapatır.

## Organizatör paneli

**Game Jam** sekmesindeki tablo her takım için şunları gösterir:

- üye sayısı,
- görev durumu,
- devlog sayısı ve son devlog zamanı,
- GitHub deposu var mı,
- açık destek talepleri.

Tabloda takımın oyununu teslim edip etmediği de görünür. Ayrıntılı liste **Teslimler** sekmesindedir.

## İzinler

| İzin | Kimde |
| --- | --- |
| `jam.manage` | Organizatör |
| `support.request` | Katılımcı |
| `support.handle` | Eğitmen, yardımcı eğitmen, organizatör |
