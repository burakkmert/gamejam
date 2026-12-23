# Etkinlik arşivi (madde 18)

## Arşiv sayfaları

- Tamamlanan etkinlik **Arşivlendi** durumuna alınınca `/arsiv` listesinde görünür.
- Liste yıla göre filtrelenir ve ad/açıklamada aranır.
- Kalıcı sayfa (`/arsiv/[slug]`) şunları gösterir:
  - açıklama ve takvim,
  - rakamlar: başvuru, katılımcı, takım, oyun, eğitim saati (veritabanında toplu sayımla),
  - yarışma teması, kazananlar, yayınlanmış oyunlar,
  - takımlar ve üyeleri,
  - eğitim programı,
  - organizatör, eğitmen ve jüri listesi,
  - sponsorlar.

## Kişisel veri yok

- Arşiv sorguları yalnızca izinli alanları seçer (`src/modules/archive/selects.ts`). Kişiler için yalnızca **ad** okunur.
- Şu alanlar hiçbir zaman okunmaz: öğrenci numarası, telefon, e-posta, transkript, not ortalaması, sınıf, ücretler ve jüri yorumları.
- Bunu bir birim test denetler: seçim nesnelerinde (iç içe dahil) yasak alan varsa test kırılır.

## Tema sürümü (kabul testi 20)

- Temalar etkinliğe aittir ve sürümlüdür. Kaydetmek yeni bir sürüm oluşturur, eski sürümler silinmez.
- Arşiv sayfası etkinliğin **kendi aktif tema sürümüyle** çizilir (`resolveEventTheme`).
- Sonradan oluşturulan bir etkinlik ya da başka bir etkinliğin teması eski etkinliği değiştirmez. Başka etkinliğe ait bir tema kimliği verilse bile kullanılmaz.
- Arşivlenmiş etkinlikte yalnızca okuma izinleri çalıştığı için tema da değiştirilemez.

## Örnek veri

`jam-2025` arşivlenmiş etkinliğinde şunlar bulunur: tema "Tek tuş", bir eğitim oturumu, iki takım, yayınlanmış oyun "Tek Tık Kahraman" ve jüri özel ödülü.
