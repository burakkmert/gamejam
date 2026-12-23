# Eğitmen ücretleri ve hakediş (madde 09)

## Ücret tarifeleri

- Organizatör **Hakediş** sekmesinden saatlik ücret tarifesi ekler. Eğitmen ve yardımcı eğitmen tarifeleri ayrıdır.
- Tarife rolün tamamı için, bir kişi için, bir oturum için ya da kişi + oturum için tanımlanabilir. Geçerli tarife şu sırayla bulunur:
  1. kişi + oturum
  2. oturum
  3. kişi
  4. rolün genel tarifesi
- Tarifeler düzenlenmez ve silinmez. Ücret değişince yeni tarife eklenir; aynı düzeyde en son eklenen geçerlidir. Böylece hangi tarihte hangi ücretin geçerli olduğu her zaman görülebilir.

## Hakediş akışı

1. Oturum bitince organizatör **gerçekleşen süreyi** (dakika) girer. Oturumun her eğitmeni için *onay bekleyen* bir hakediş oluşur. Planlanan süre ayrıca saklandığı için ikisi karşılaştırılabilir.
2. Onay bekleyen hakedişin süresi değiştirilebilir.
3. **Onay** anında geçerli tarife bulunur; saatlik ücret ve tutar (süre × ücret, kuruşa yuvarlanmış) hakedişe **kopyalanır** (kabul testi 16). Tarife sonradan değişse de onaylı tutar değişmez. Tarifesi olmayan eğitmen varsa onay yapılmaz.
4. Onaylı hakediş **ödendi** olarak işaretlenebilir (ödeme notuyla).

Aynı hakediş iki kez onaylanamaz: onay, `status = PENDING` koşullu güncellemeyle yapılır.

## Değiştirilemezlik (kabul testi 17)

- Onaylı ya da ödenmiş hakedişin süresi, ücreti ve tutarı değiştirilemez; hakediş silinemez.
- Hata varsa **düzeltme kaydı** eklenir: tutar farkı (eksi olabilir) ve zorunlu gerekçe. Geçerli tutar = tutar + düzeltmelerin toplamı.
- Düzeltme kaydı da değiştirilemez ve silinemez; yanlış düzeltme yeni bir düzeltmeyle geri alınır.
- Kural iki katmanda uygulanır:
  - uygulama kodu (`src/modules/payouts/service.ts`),
  - veritabanı tetikleyicileri (`prisma/sql/payout-immutable.sql`, migration'a eklenir). Kodda hata olsa ya da doğrudan SQL çalıştırılsa bile onaylı tutar değişmez.
- Bütün işlemler denetim kaydına yazılır: tarife ekleme, süre girme, onay, ödeme, düzeltme.

## Görünürlük (kabul testi 18)

- Eğitmen `/etkinlik/[slug]/hakedis` sayfasında **yalnızca kendi** hakedişlerini görür. Filtre veritabanı sorgusundadır; başkasının kaydı hiç okunmaz.
- `GET /api/etkinlik/[slug]/hakedisler/[id]` başka eğitmenin hakedişi için **404** döner, kaydın varlığı bile sızmaz.
- Organizatör hepsini görür. Arşivlenmiş etkinlikte organizatör ve eğitmen yalnızca görüntüleyebilir.

## Raporlar

- Kişi bazında onaylı süre, onay bekleyen süre, hakediş, ödenen ve kalan tutar.
- Etkinliğin toplam eğitim maliyeti (yalnızca onaylı hakedişler, düzeltmeler dahil).
- **CSV indir** (Excel'de Türkçe karakterlerle açılır) ve **Yazdır / PDF** (tarayıcının "PDF olarak kaydet" seçeneğiyle).
