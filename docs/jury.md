# Jüri değerlendirmesi ve sonuçlar (madde 13)

## Kriterler (kabul testi 15)

- Organizatör **Jüri ve sonuçlar** sekmesinden kriterleri girer: ad, açıklama, puan aralığı (en düşük ve en yüksek) ve ağırlık. En fazla 8 kriter girilebilir.
- Aşağıdaki durumlarda kayıt reddedilir ve hata alanın altında gösterilir:
  - ağırlıkların toplamı 100 değil,
  - aralık hatalı (en düşük ≥ en yüksek),
  - değerler tam sayı değil,
  - aynı adla iki kriter var.
- Bir değerlendirme onaylandıktan sonra kriterler kilitlenir; aynı oyunlar farklı kriterlerle puanlanmış olmasın diye.
- **Eşitlik kuralı:** Önce ayarda seçilen kriterin ortalamasına bakılır, o da eşitse jüriye giden sürümü daha erken teslim eden takım öne geçer.

## Atama

- Jüri etkinlik bazında atanır (Roller sekmesinde JURY rolü).
- Organizatör atamayı iki yoldan yapar:
  - "bütün jürileri bütün oyunlara ata",
  - jüri jüri seçim yapmak.
- Değerlendirilebilecek oyunlar, en az bir sürümü olanlardır.
- Değerlendirmeye başlanmış bir atama kaldırılamaz.
- **Jüri yalnızca atandığı oyunları görür.** Atanmamış bir oyunun değerlendirme sayfası 404 döner; liste sorgusu da yalnızca atamaları okur.

## Değerlendirme (kabul testi 14)

- Jüri `/etkinlik/[slug]/juri/[oyun]` sayfasında oyunu oynar (HTML5 ise sandbox'lı iframe), kriterleri puanlar ve yazılı geri bildirim bırakır.
- **Taslak kaydet:** boş kriter olabilir; aralık dışı ya da tam sayı olmayan puan yine reddedilir.
- **Onayla:** bütün kriterler ve en az 10 karakterlik geri bildirim zorunludur.
- Onaylanan değerlendirme **değiştirilemez ve silinemez.** Bunu iki katman zorlar:
  - uygulama kodu (koşullu güncelleme),
  - veritabanı tetikleyicileri (`prisma/sql/jury-immutable.sql`): onaylanmış değerlendirmenin satırı ve puanları güncellenemez, silinemez, yeni puan eklenemez.
- **Bir jüri başka jürinin puanını değiştiremez:**
  - Değerlendirme her zaman (oyun, işlemi yapan jüri) anahtarıyla bulunur.
  - Formdan başka bir jüri kimliği alınmaz.
  - Tetikleyici değerlendirmenin sahibinin değiştirilmesini de engeller.
- Değerlendirme şu durumlardan birinde açılır:
  - takım sürümü kesinleştirdiyse,
  - teslim süresi dolduysa.
- **Eksik değerlendirmeler:** Organizatör atanmış ama onaylanmamış değerlendirmeleri listede görür.

## Nihai puan

1. Her kriter puanı 0–100'e ölçeklenir: `(puan − en düşük) / (en yüksek − en düşük) × 100`.
2. Jürinin puanı = ölçeklenmiş puanların ağırlıklı ortalaması.
3. Oyunun puanı = onaylanmış değerlendirmelerin jüriler arasında ortalaması.

Onaylanmış değerlendirmesi olmayan oyun sıralamaya girmez.

## Sonuçlar ve ödüller

- Sonuçlar takvimdeki **Sonuçlar** aşamasının başlangıcında açıklanır (sunucu saati).
- Öncesinde `/etkinlik/[slug]/sonuclar` geri sayım gösterir; yalnızca `jury.manage` izni olan organizatör önizler.
- Birden fazla ödül kategorisi tanımlanabilir:
  - **Jüri sıralaması:** belirli bir sıra, ör. 1. ve 2.
  - **Halkın favorisi:** en çok oy alan oyun.
  - **Organizatör seçimi:** ör. en iyi görsel tasarım.

## Halkın favorisi (kabul testi 24)

- Giriş yapmış her kullanıcı **etkinlik başına bir oy** verir. Veritabanında `(eventId, userId)` tekil kısıtı vardır:
  - Aynı anda gelen iki oydan yalnızca biri kaydedilir; ikincisi "zaten oy verdiniz" uyarısı alır.
  - Sayım her zaman oy kayıtlarından yapılır (ayrı bir sayaç alanı yoktur), bu yüzden eş zamanlı oylarda da tutarlıdır.
- Oy verilemeyen durumlar:
  - kendi takımının oyunu,
  - yayınlanmamış oyun,
  - sonuçlar açıklandıktan sonra.
- **Hız sınırı:** kullanıcı başına 10 dakikada 10, IP başına 30 deneme (`RateLimitHit` tablosu, birden fazla sunucuda da ortak).
- Oy sayıları sonuçlar açıklanınca oyun sayfasında görünür.
