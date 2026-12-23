# Sertifika ve belgeler (madde 16)

## Türler ve şablonlar

- Belge türleri: katılımcı, eğitmen, yardımcı eğitmen, jüri, ödül.
- Her etkinlik ve her tür için şablon düzenlenebilir: başlık, metin (`{{ad}}`, `{{etkinlik}}`, `{{odul}}`), iki imza alanı (ad ve unvan) ve isteğe bağlı arka plan görseli (PNG/JPG, A4 yatay).

## Otomatik tanımlama

**Belgeler → Belgeleri tanımla ve üret** koşulları sağlayanlara belge tanımlar:

| Tür | Koşul |
| --- | --- |
| Katılımcı | Devam eşiği; ayara göre takımın oyun teslimi de |
| Eğitmen / yardımcı eğitmen | En az bir oturumda görev |
| Jüri | En az bir onaylanmış değerlendirme |
| Ödül | Sonuçlar açıklandıktan sonra, kazanan oyunun takım üyeleri (ödül adıyla) |

Aynı belge iki kez tanımlanmaz: `etkinlik:kişi:tür:ödül` anahtarı benzersizdir.

## PDF üretimi (kuyruk)

- Tanımlanan belge `PENDING` durumunda kuyruğa girer. PDF'i zamanlanmış iş ya da organizatörün düğmesi üretir (`pdf-lib`).
- Türkçe karakterler için DejaVu Sans fontu gömülür (`assets/fonts`, serbest lisans).
- Her belgede şunlar bulunur:
  - benzersiz ve tahmin edilemez bir numara (`GJ-2026-XXXX-XXXX`, karışabilecek 0/O ve 1/I/L karakterleri olmadan),
  - doğrulama sayfasına giden QR kod.
- Üretilen PDF özel kovaya yazılır; yalnızca belge sahibi ve organizatör indirebilir.
- Üretim başarısız olursa belge `FAILED` olur ve en fazla 3 kez yeniden denenir.
- Belge hazır olunca sahibine bildirim ve e-posta gider.

## Doğrulama ve iptal (kabul testi 22)

- Herkese açık `/belge-dogrula/[numara]` sayfası (QR bu adrese gider) belgenin durumunu gösterir. Sayfada ad, etkinlik ve belge bilgisi dışında kişisel veri yoktur.
- Organizatör belgeyi gerekçe yazarak iptal eder. İptal denetim kaydına yazılır ve geri alınamaz.
- **İptal edilen belge doğrulama sayfasında kırmızı "GEÇERSİZ — bu belge iptal edilmiştir" olarak görünür.** Henüz üretilmemiş belge de geçerli sayılmaz.
- Kullanıcı bütün belgelerini `/belgelerim` sayfasında görür ve indirir.

## Örnek veri

- `GJ-2025-DEMO-GCRL` ve `GJ-2025-DEMO-AWRD`: demo katılımcının belgeleri (kuyrukta; `npm run jobs:run` ile üretilir).
- `GJ-2025-TEST-IPTL`: iptal edilmiş belge.
