# Başvuru, dosya güvenliği ve e-posta kuyruğu

## Öğrenci hesabı

1. Öğrenci `/kayit` sayfasında ad, öğrenci e-postası ve şifreyle hesap açar.
2. Yalnızca yayındaki etkinliklerin ayarlarında tanımlı alan adıyla (ör. `ogr.balikesir.edu.tr`) kayıt olunabilir. Alan adı tam eşleşmelidir: `kotu-ogr.balikesir.edu.tr` ya da `ogr.balikesir.edu.tr.kotu.com` kabul edilmez.
3. E-postaya 24 saat geçerli, tek kullanımlık bir doğrulama bağlantısı gider. Doğrulama sayfa açılınca değil, sayfadaki düğmeye basınca yapılır; böylece e-posta programlarının bağlantıyı önceden açması token'ı harcamaz.
4. E-posta doğrulanmadan başvuru yapılamaz. Panelden yeni bağlantı istenebilir (saatte en fazla 3).

### Okul e-postasına ulaşamayan öğrenci (kişisel e-postayla kayıt)

Yönerge üniversite e-postasının ve öğrenciliğin doğrulanmasını ister. Bu şart korunur; okul adresine doğrulama
e-postası ulaşmayan öğrenci için organizatörün açabileceği bir istisna vardır.

1. **Ayar:** etkinliğin **Ayarlar** sekmesinde "Kişisel e-postayla başvuruya izin ver" (`EventSettings.allowPersonalEmail`).
   Varsayılan kapalıdır; kopyalanan etkinlikte de kapalı başlar. Kapalıyken hiçbir şey değişmez.
2. **Kayıt:** yayındaki en az bir etkinlikte açıksa `/kayit` sayfasının "Öğrenciyim" yolunda "Okul e-postama ulaşamıyorum"
   seçeneği çıkar. Kişisel e-posta, okul e-postası ve öğrenci numarası istenir. Doğrulama bağlantısı **yalnızca kişisel
   adrese** gider. Okul adresinin alan adı bugünkü kuralla denetlenir (yayındaki etkinliklerin izin verdiği alan adı, tam
   eşleşme); kişisel adres bir okul alan adı olamaz. Kayıt hız sınırı öğrenci ve ekip kaydıyla ortaktır.
3. **Beyan, doğrulama değil:** okul adresi ve numara `User.schoolEmail` ve `User.claimedStudentNumber` sütunlarına yazılır
   (ikisi de benzersiz). Bunlar `User.email` ve `User.studentNumber` ile çakışmaz; böylece başkasının adresini yazan biri
   o öğrencinin kaydını kilitleyemez: adresin gerçek sahibi okul e-postasını doğrulayarak normal yoldan kayıt olabilir.
   Aynı okul adresi ya da numarayla ikinci kişisel hesap açılamaz; kişisel yolda okul adresi ya da numara başka bir
   hesapta (beyan ya da gerçek) varsa kayıt reddedilir. Bütün çakışmalarda aynı genel mesaj gösterilir; hangi bilginin
   kimde olduğu söylenmez.
4. **"Öğrenciliği doğrulanmadı":** bu hesap yalnızca ayarı açık etkinliğe, okul adresi o etkinliğin alan adına uyuyorsa ve
   başvurudaki numara beyan edilen numarayla aynıysa başvurabilir. Transkript zaten zorunludur. Numara hesaba
   (`User.studentNumber`) yazılmaz; profilden değiştirilemez.
5. **Organizatör:** başvuru listesinde "kişisel e-posta · öğrencilik doğrulanmadı" rozeti, başvuru ekranında beyan edilen
   okul adresi ve numarasıyla bir uyarı görür. Transkripti inceleyip **Öğrenciliği doğrula** ya da **Öğrenciliği reddet**
   der. Ret başvuruyu gerekçesiyle reddeder ve adaya e-posta gider. Doğrulama, okul adresi ya da numara o arada başka
   bir hesapta doğrulanmışsa reddedilir (organizasyon ekibi kişiyle görüşür).
6. **Sunucu kuralı:** doğrulanmamış başvuru kabul edilemez, asil ya da yedek yapılamaz (`applyDecision`; elle karar,
   sıralamayı uygulama ve yedekten otomatik davet). Kabul ya da yedek yapılmış başvurunun doğrulaması geri alınamaz.
7. **Denetim kaydı:** `account.personal_email_registered` (yalnızca okul alan adı yazılır, adresin kendisi değil),
   `application.created` (`studentVerified: false`), `application.student_verified` (önce/sonra) ve
   `application.student_rejected`.
8. **Gösterim:** okul adresi hiçbir ekranda doğrulanmış gibi gösterilmez: profilde "Okul e-postası (beyan) · Doğrulanmadı",
   panelde ve başvuru formunda açıklama, Kullanıcılar listesinde rozet.

Kurallar: `src/modules/accounts/personal-email-rules.ts` (birim testli), kayıt `register.ts`, sunucu kuralı
`applications/selection-service.ts` ve `evaluation.ts`. Migrasyon: `20261225120000_kisisel_eposta` (yalnızca sütun ve
benzersiz indeks ekler; var olan veriye dokunmaz).

**Bilinen sınırlılık:** Üniversitenin öğrenci bilgi sistemiyle (OBS) entegrasyon yoktur. E-posta doğrulaması adresin kişiye ait olduğunu kanıtlar; öğrencilik durumu (sınıf, not ortalaması) organizatör tarafından yüklenen transkript üzerinden kontrol edilir ve başvuruda `studentVerifiedAt` alanıyla işaretlenir.

## Başvuru formu

Adres: `/etkinlik/[slug]/basvuru`.

| Alan | Kural |
| --- | --- |
| Ad soyad, öğrenci no, telefon | Zorunlu. Öğrenci numarası 5–12 hane; telefon boşluk ve tire temizlenerek saklanır. |
| Fakülte / bölüm | Zorunlu. Liste yönetim panelinden (`/yonetim/fakulteler`) gelir. |
| Sınıf, not ortalaması | Zorunlu. Ortalama 0–4; virgül ya da nokta kabul edilir. |
| Kategori | Programcı ya da tasarımcı. |
| Transkript | İlk başvuruda zorunlu. PDF, en fazla 10 MB. Özel kovaya yüklenir. |
| GitHub, portfolyo, deneyim, teknolojiler, motivasyon | İsteğe bağlı. GitHub alanı yalnızca github.com kabul eder (sunucunun rastgele adreslere istek atmasını önler). |
| Ek sorular | Organizatör **Başvuru formu** sekmesinden ekler; zorunluluğunu değiştirir ya da formdan kaldırır. Kaldırılan sorunun eski cevapları silinmez. |

Doğrulama kuralları `src/modules/applications/application.schema.ts` içinde tek yerde tanımlıdır.

### Başvuru kuralları

- **Mükerrer başvuru (kabul testi 01):** Veritabanında `(eventId, userId)` benzersizdir. Aynı anda iki başvuru gönderilse bile ikincisi veritabanı tarafından durdurulur ve kullanıcıya "Bu etkinliğe zaten başvurdunuz" mesajı gösterilir.
- Başvuru yalnızca **başvuru aşaması açıkken** yapılır ve güncellenir (`isPhaseOpen`). Süre bitince form kilitlenir.
- Organizatör karar verdikten sonra başvuru değiştirilemez. Güncelleme koşullu yapılır (`WHERE status = 'SUBMITTED'`); öğrenci kaydederken organizatör karar verirse değişiklik reddedilir.
- Öğrenci numarası hesaba bir kez yazılır ve başka hesapta kullanılamaz. Önceki yıllarda reddedilme bilgisi bu numarayla bulunur. Kişisel e-postayla açılmış hesapta numara hesaba yazılmaz; başvurudaki numara kayıtta beyan edilenle aynı olmalıdır.
- Başvuru alınınca kişiye etkinlikte "başvuru sahibi" rolü verilir ve "başvurunuz alındı" e-postası kuyruğa eklenir.
- Başvuru sahibi durumunu panelinden takip eder.

## Dosya güvenliği

| Kontrol | Uygulama |
| --- | --- |
| Dosya türü | Tarayıcının söylediği türe ve uzantıya güvenilmez; dosyanın ilk baytları (imza) kontrol edilir. `.pdf` uzantılı bir resim reddedilir. |
| İzinli biçimler | Transkript: PDF. Görseller: PNG, JPEG, WEBP. SVG kabul edilmez (içinde çalıştırılabilir kod olabilir). |
| Boyut | Transkript 10 MB, görsel 5 MB. Sunucu işlemlerinin istek sınırı 12 MB. |
| Dosya adı | Kullanıcının verdiği ad depolamada kullanılmaz; anahtar `transcript/2027/<rastgele-uuid>.pdf` biçimindedir. Görüntülenen ad yol parçalarından ve tehlikeli karakterlerden temizlenir. |
| Bütünlük | Her dosyanın SHA-256 özeti `FileObject` tablosunda saklanır. |
| Erişim (kabul testi 06) | Dosyalar `/api/dosyalar/[id]` adresinden açılır. Özel dosyaları yalnızca yükleyen kişi, o etkinlikte başvuruları görme izni olan organizatör ve sistem yöneticisi açabilir. İzin varsa depolamaya **5 dakika geçerli imzalı bağlantıyla** yönlendirilir. İzin yoksa 404 döner. |
| Kovalar | Herkese açık kova (logo, kapak) ve özel kova (transkript) ayrıdır. |

## E-posta kuyruğu (kabul testi 04)

E-posta gönderimi iş kaydından ayrıdır:

1. İşlem (ör. başvuru) ve e-posta aynı transaction içinde kaydedilir; e-posta `EmailMessage` tablosuna `PENDING` olarak yazılır.
2. Cevap kullanıcıya döndükten hemen sonra kuyruk işlenir (`after()`).
3. SMTP hata verirse başvuru kaydı etkilenmez. E-posta `FAILED` olur, hata mesajı saklanır ve 1, 4, 16, 64 dakika gibi artan aralıklarla yeniden denenir (en fazla 5 deneme). Sunucu gönderim sırasında kapanırsa e-posta `SENDING` durumunda kalır; 15 dakika sonra yarım kalmış sayılır ve yeniden denenir.
4. Bir e-posta önce koşullu güncellemeyle `SENDING` durumuna alınır; iki işlem aynı anda çalışsa bile aynı e-posta iki kez gönderilmez.
5. Zamanlanmış iş: canlı ortamda bir zamanlayıcı `POST /api/cron/jobs` adresine `Authorization: Bearer <CRON_SECRET>` başlığıyla istek atar. Yerelde `npm run jobs:run` ile elle çalıştırılır.

## Tema görselleri

Tema sekmesinden logo, kapak ve arka plan görseli yüklenir. Yükleme yeni bir **taslak** tema sürümü oluşturur. Ön izlendikten sonra sürüm geçmişinden yayına alınır.

## Aday değerlendirme (madde 04)

Organizatör ekranları: **Başvurular**, **Seçim**, **Puanlama**, **E-postalar** sekmeleri.

- **Liste:** kategori, durum, fakülte, bölüm, sınıf, en az not ortalaması ve ad/öğrenci no ile filtrelenir; sayfa başına 20 başvuru. Filtreleme ve sayfalama sunucuda yapılır. CSV olarak dışa aktarılır (Excel'de Türkçe karakterlerle açılır; formül enjeksiyonuna karşı korumalıdır).
- **Bağımsız puanlama:** Her organizatör 1–5 rubrikle (portfolyo, deneyim, teknoloji, motivasyon) puan verir. Puan `(başvuru, organizatör)` çiftiyle saklanır; herkes yalnızca kendi puanını oluşturur ve değiştirir. Özel notlar yalnızca organizatörlere görünür.
- **GitHub:** Otomatik ön puan 0–100. GitHub özeti başvuru gönderildiğinde ve liste açıldığında arka planda çekilir, `GithubProfile` tablosunda 24 saat önbellekte tutulur. GitHub'a ulaşılamazsa sayfa yine açılır, puan "bekliyor" görünür ve diğer kriterler işlemeye devam eder (kabul testi 21). Organizatör ön puanı gerekçe yazarak değiştirebilir.
- **Öğrencilik onayı:** Organizatör transkripti inceleyip "öğrenciliği onayla" der.
- **Önceki ret (kabul testi 03):** Adayın öğrenci numarası önceki yılların etkinliklerinde aranır; reddedilmişse bonus eklenir.
- **Puan hesabı:** Her kriter 0–1 arasına çekilir, kategori ağırlıklarıyla çarpılır; organizatörlerin ortalaması alınır, sınıf ve önceki ret bonusları eklenir. Organizatör puanları arasındaki fark eşiği aşarsa aday "tartışılacak" olarak işaretlenir.
- **Ağırlıklar ve oyun sözlüğü** Puanlama sekmesinden değiştirilir. Bir kategorinin ağırlık toplamı 100 değilse kaydedilmez.

## Seçim ve kabul (madde 05)

1. **Seçim** sekmesi her kategoride puan sırasını ve planı gösterir: boş kontenjan kadar kabul, yedek sayısı kadar yedek, kalanlar ret. Eşitlikte motivasyon, sonra başvuru zamanı belirler.
2. "Sıralamaya göre sonuçları uygula" her kararı ayrı bir transaction'da uygular ve adaylara e-posta kuyruğa eklenir.
3. **Elle karar:** Sıralamadan farklı bir karar verilirse gerekçe zorunludur; gerekçe başvuruya ve işlem kaydına yazılır.
3a. **Öğrencilik doğrulaması:** kişisel e-postayla kayıt olmuş adayın öğrenciliği doğrulanmadan kabul ya da yedek kararı verilemez; sıralama planı ve yedekten otomatik davet bu adayları atlar (bkz. "Okul e-postasına ulaşamayan öğrenci").
4. **Kontenjan koruması (kabul testi 02):** Kabul işlemi transaction içinde etkinliğin ayar satırını kilitler (`SELECT ... FOR UPDATE`), dolu yerleri ondan sonra sayar. İki organizatör aynı anda son yeri verirse ikincisi "kontenjan dolu" hatası alır.
5. **Katılım daveti:** Kabul edilen adaya, ayarlardaki gün sayısı kadar geçerli bir bağlantı gider (`/davet?token=...`). Aday "Katılıyorum" ya da "Katılamıyorum" der. Katılan adaya "katılımcı" rolü verilir.
6. **Tek kullanımlık bağlantı (kabul testi 05):** Veritabanında yalnızca token özeti tutulur; cevap verilince özet silinir. Aynı bağlantı ikinci kez açılırsa "geçersiz" denir.
7. **Süresi dolan davetler:** Zamanlanmış iş (`/api/cron/jobs`, yerelde `npm run jobs:run`) süresi geçen davetleri `EXPIRED` yapar ve boşalan yere yedek listesindeki sıradaki adayı otomatik davet eder. Davetini reddeden adayın yeri de aynı şekilde yedeğe geçer.
8. **E-postalar** sekmesi etkinliğin bütün e-postalarını gönderim durumu, deneme sayısı ve son hatayla listeler; "Yeniden gönder" düğmesi vardır.
