# Bütçe, envanter, ikram, görevler ve istatistikler (Faz 7-C)

Yönetim menüsündeki yeri: **Bütçe**, **Envanter**, **İkram**, **Görevler**, **İstatistik**.

## Yetki

| İşlem | İzin | Kimde var |
|---|---|---|
| Görüntüleme, CSV/PDF indirme | `reports.view` | Organizatör, sistem yöneticisi |
| Ekleme, düzenleme, silme | `budget.manage` | Organizatör, sistem yöneticisi |

- **Arşivlenmiş etkinlik:** `budget.manage` kapalıdır, sayfalar salt okunur açılır.
- **Yetkisiz kullanıcı:** Katılımcı gibi yetkisi olmayan biri sayfada yalnızca "yetkiniz yok" mesajını görür. Dışa aktarma adresleri ona 404 döner.
- **Herkese açık etkinlik sayfası:** Sponsorların yalnızca adı, adresi, düzeyi ve logosu görünür. Tutar ve katkı türü sorguya hiç alınmaz.

## Maliyet raporu

Raporun gelir ve gider satırları iki kaynaktan gelir:

1. **Elle girilen kalemler (`BudgetItem`):** fakülte desteği, ödül, basılı materyal vb.
2. **Rapor anında hesaplanan kalemler** (sayfada "otomatik" etiketiyle görünür):

   | Kalem | Tür | Hesap |
   |---|---|---|
   | Onaylı ve ödenmiş hakedişler | Gider | Düzeltmeler dahil toplam |
   | İkram planı | Gider | Kişi sayısı × kişi başı maliyet |
   | Satın alınan ekipman | Gider | Adet × birim maliyet; birim maliyeti boş olan ödünç ekipman sayılmaz |
   | Nakdi sponsorluk | Gelir | Sponsorun tutarı |

**Ayni sponsorluklar:** Nakit akışına girmez; tahmini değerleriyle ayrı bir listede gösterilir.

**Neden kopyalanmıyor?** Otomatik kalemler bütçe tablosuna yazılmaz. Böylece bir hakediş düzeltildiğinde ya da ikram planı değiştiğinde rapor kendiliğinden güncel kalır ve hiçbir tutar iki kez sayılmaz.

**Para hesabı:** Tutarlar kuruş (tam sayı) üzerinden toplanır, kayan nokta hatası birikmez. Formlarda virgül de nokta da ondalık ayracı kabul edilir.

**Çıktılar:** CSV (Excel'de açılır, ondalıklar virgülle) ve PDF (pdf-lib; Türkçe karakterler için DejaVu Sans gömülü).

## Envanter ve tahsis

- **Kayıt:** Her ekipmanın adedi, kategorisi, seri numaraları ve (satın alındıysa) birim maliyeti tutulur.
- **Tahsis kuralı:** Bir takıma verilen adet, boşta duran adedi geçemez.
  - Servis, ekipman satırını `SELECT … FOR UPDATE` ile kilitler ve boştaki adedi kilitten sonra hesaplar.
  - Böylece iki organizatör aynı anda son adetleri farklı takımlara veremez.
- **Adet değişikliği:** Envanter adedi, takımlardaki adedin altına düşürülemez.
- **Silme:** Takımda duran ekipman envanterden çıkarılamaz; önce iade alınmalıdır.
- **İade:** İade alınan ekipman yeniden boşa düşer.

## İkram planı

- **Plan satırı:** Gün × öğün başına tek satır tutulur. Aynı gün ve öğünü yeniden kaydetmek mevcut satırı günceller.
- **Kişi sayısı önerisi:** Onaylı katılımcılar ile etkinlikte görevli ekibin (organizatör, eğitmen, jüri) toplamıdır. Elle değiştirilebilir.

## Organizatör görevleri

- **Durumlar:** Yapılacak → Yapılıyor → Tamamlandı. Görev tamamlanınca tarih yazılır, yeniden açılınca silinir.
- **Sorumlu:** Görev yalnızca etkinliğin organizatörlerine atanabilir.
- **Gecikme:** Son tarihi geçmiş ve bitmemiş görevler "gecikti" olarak işaretlenir.

## İstatistik paneli

- **Gruplama:** Dağılımlar veritabanında `groupBy` ile hesaplanır. Yalnızca toplamlar döner, kişisel veri seçilmez.
- **Göstergeler:**
  - Başvuru akışı: kabul oranı, onay oranı.
  - Başvuru dağılımları: duruma, fakülteye, sınıfa ve alana göre.
  - Eğitim: oturum bazında devam oranı (sertifika eşiği çizgisiyle) ve eğitim saati.
  - Jam: teslim oranı, jüri ilerlemesi.
  - Hakediş ve bütçe özeti.
- **Yıllar arası karşılaştırma:**
  - Kullanıcının yönetimine eriştiği yayındaki ve arşivlenmiş etkinlikleri kapsar; sistem yöneticisi hepsini görür.
  - Değişim, bir önceki etkinliğe göre hesaplanır.
  - Henüz verisi olmayan etkinlik "düşüş" gibi gösterilmez.
- **Grafikler:** Recharts ile çizilir. Renkler doğrulanmış paletin açık ve koyu adımlarıdır, renk körlüğü ayrımı ve kontrast kontrol edilmiştir. Her grafiğin üzerine gelince değer kutusu çıkar, aynı veri tablo olarak da durur.
- **Çıktılar:** CSV ve PDF; ikisi de aynı bölümleri kullanır.

## Testler

- `tests/unit/budget.test.ts`:
  - maliyet raporu (otomatik kalemler, ayni sponsorluk, kuruş hassasiyeti, bütçe açığı),
  - ikram maliyeti,
  - envanter müsaitliği,
  - görev durumları,
  - form ayrıştırma.
- `tests/unit/reports.test.ts`:
  - dağılımlar, oranlar, başvuru akışı,
  - yıllar arası değişim.

## Tekrar başvurular ve alan filtresi

- **Alan filtresi:** İstatistik sekmesinde "Tümü / Programcı / Tasarımcı" seçimi (`?alan=programci|tasarimci`)
  başvuru grafiklerini ve tekrar başvuru tablosunu o alana daraltır. Tanınmayan değer filtresiz sayılır.
- **Tekrar başvuru raporu** (`repeatReport`, `modules/reports/rules.ts`): bu etkinliğin her başvurusu, aynı
  öğrenci numarasıyla **önceki yıllardaki** etkinliklere yapılmış başvurulara göre gruplanır:
  ilk kez başvuran, daha önce katılmış (onaylamış), daha önce reddedilmiş, daha önce başka bir sonuçla
  başvurmuş. Öncelik bu sıradadır (hem katılmış hem reddedilmiş olan "katılmış" sayılır). Her grubun
  büyüklüğü, payı ve grup içi kabul oranı gösterilir. Kabul tanımı başvuru akışıyla aynıdır (sonradan
  vazgeçen ya da onay süresini kaçıran da kabul edilmişti). Bu tablo, örneğin daha önce reddedilenlere
  verilen ek puanın etkisini izlemeye yarar. Yalnızca sayılar gösterilir; öğrenci numaraları sorgu içinde kalır.
  Tablo CSV ve PDF çıktısında da yer alır.
