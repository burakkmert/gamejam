# Eğitim kampı ve yoklama

## Eğitim oturumları (madde 06)

- Organizatör **Eğitimler** sekmesinden oturum ekler: başlık, açıklama, başlangıç–bitiş, konum. Planlanan süre saatlerden hesaplanıp saklanır.
- Bir oturuma birden fazla eğitmen ve yardımcı eğitmen atanabilir. Atanabilecek kişiler, etkinlikte eğitmen ya da yardımcı eğitmen rolü olanlardır.
- **Program değişikliği:** Bir oturumun saati ya da yeri değişirse etkinliğin bütün katılımcılarına ve oturumun eğitmenlerine e-posta kuyruğa eklenir.
- **Program sayfası** (`/etkinlik/[slug]/program`): oturumlar gün gün listelenir. Yalnızca o etkinliğin katılımcıları, eğitmenleri ve organizatörleri görür; başka etkinliğin katılımcısı 404 alır.
- **Oturum sayfası:**
  - Materyaller: PDF, PPTX, DOCX, ZIP (kaynak kodu), görsel, kısa MP4 (en fazla 25 MB) ya da bağlantı. Dosya kontrolleri başvurudaki kurallarla aynıdır (içerik imzası, boyut, rastgele ad). Materyalleri yalnızca o etkinliğin üyeleri açabilir.
  - Soru–cevap: katılımcı sorar, eğitmen cevaplar.
  - Değerlendirme: katılımcı her oturumu oturum başladıktan sonra **bir kez** 1–5 puanlar ve yorum bırakır (`(sessionId, userId)` benzersiz).

## Yoklama (madde 08)

### Elle yoklama

Eğitmen listeden her katılımcı için var / geç / mazeretli / mazeretsiz seçer.

### QR yoklama (kabul testleri 08–09)

1. Eğitmen oturum sayfasında **QR yoklamayı aç** der; ekranda QR gösterilir.
2. QR'daki bağlantıda bir token vardır: `oturumId.pencere.imza`. İmza, sunucudaki gizli anahtarla (`QR_SECRET`) üretilen HMAC-SHA256'dır; anahtar tarayıcıya hiç gelmez.
3. Pencere 60 saniyedir; ekrandaki QR her dakika kendiliğinden yenilenir. Sunucu yalnızca şu anki ve bir önceki pencerenin token'ını kabul eder; **eski bir QR'ın fotoğrafı işe yaramaz.**
4. Katılımcı kodu telefonuyla okutur, giriş yapar ve "Yoklamaya katıl" der. Sunucu sırasıyla şunları kontrol eder:
   - token imzası ve süresi,
   - oturumun var olması ve yoklamaya açık olması (varsayılan: başlangıçtan 15 dk önce – bitişten 15 dk sonra),
   - kişinin o etkinliğin katılımcısı olması.
5. Aynı oturuma ikinci kayıt veritabanındaki `(sessionId, userId)` benzersizlik kuralıyla engellenir.
6. Başlangıçtan 10 dakika (varsayılan) sonra okutan "geç" sayılır.

Bu üç süre **Ayarlar** sekmesindeki "Eğitim ve takımlar" bölümünden değiştirilir (`EventSettings`: `lateAfterMinutes`, `checkInBeforeMinutes`, `checkInAfterMinutes`).

### Değişiklik kaydı

Her yoklama kaydı ve değişikliği `AttendanceChangeLog` tablosuna eski değer, yeni değer, yöntem (elle/QR), değiştiren ve zamanla yazılır. Kayıt, elle yoklama sayfasında listelenir.

### Devam oranı

- "Var" ve "geç" katılım sayılır. Mazeretli oturumlar paydadan düşülür. Kaydı olmayan bitmiş oturum "yok" sayılır. Henüz bitmemiş oturumlar hesaba girmez.
- Eşik etkinlik ayarlarından okunur (varsayılan %70).
- Katılımcı kendi oranını program sayfasında görür; eşiğin altındaysa ya da eşiğe 10 puandan az kaldıysa uyarı gösterilir.
- Organizatörün **Devam** sekmesinde herkesin oranı ve "koşulu karşılamayanlar" listesi vardır; bu liste sertifika kararında kullanılır.

## Devamsızlık uyarısı

Devam oranı kalan oturumlarla birlikte değerlendirilir (`attendanceRisk`, `modules/trainings/rules.ts`).
Kalan oturumların hepsi mazeretsiz sayılır (en kötü durum):

| Seviye | Anlamı | Gösterim |
| --- | --- | --- |
| Yeterli | Oran eşiğin en az 10 puan üstünde ve kalan oturumlarda pay var | Yeşil |
| Sınırda | Eşikte ama 10 puandan yakın ya da kalan oturumların hepsine katılması gerekiyor | Sarı |
| Eşiğin altında | Şu an eşiğin altında; kalan oturumların en az *k* tanesine katılırsa yetişir | Kırmızı |
| Eşiğe ulaşamaz | Kalan oturumların hepsine katılsa da eşiğe ulaşamaz (ya da eğitimler bitti) | Koyu kırmızı |

- **Katılımcı paneli** (`/panel`, "Devam durumum"): yayındaki her etkinlik için oran çubuğu, eşik çizgisi ve
  ne yapması gerektiğini söyleyen açıklama (ör. "kalan 7 oturumun en az 6 tanesine katılmalısınız").
- **Organizatör** (Devam sekmesi): her katılımcının seviyesi ve "Gerekli" sütunu (kalan oturumlardan kaç tanesi gerekli).
- **Otomatik uyarı** (zamanlanmış iş, `sendAbsenceWarnings`): son 30 günde oturumu biten yayındaki etkinliklerde
  "eşiğin altında" ya da "eşiğe ulaşamaz" seviyesindeki aktif katılımcılara uygulama içi bildirim ve e-posta
  (`reminder.absence_warning` şablonu, E-postalar sekmesinden düzenlenebilir). Her seviye kişi başına bir kez
  gönderilir (`ReminderLog`); durum "eşiğin altında"dan "ulaşamaz"a kötüleşirse ikinci uyarı gider.

## Takvim görünümü ve takvime ekleme

- **Program sayfası** (`/etkinlik/[slug]/program`): "Liste" ve "Takvim" görünümü (`?gorunum=takvim`). Takvim,
  oturumların yer aldığı her ay için Pazartesi başlayan bir ızgaradır. Bugün işaretlenir; oturumlar
  yaklaşan / şu an / geçmiş olarak, katılımcı için katılmadığı oturumlar ayrıca renklenir (renk yanında
  ekran okuyucu için durum metni de vardır). Dar ekranda ızgara yerine günlere bölünmüş liste gösterilir.
  Günler Türkiye saatine göre belirlenir (`modules/trainings/calendar.ts`).
- **Takvimime ekle** (`/etkinlik/[slug]/program/takvim.ics`): programın iCalendar (RFC 5545) dosyası;
  Google Takvim, Apple Takvim ve Outlook'a eklenir. Her oturumun UID'si sabittir: dosya yeniden içe
  aktarıldığında oturumlar çoğalmaz, güncellenir. Metinler kaçışlanır, uzun satırlar 75 baytta katlanır.
  Programı görme izni olan etkinlik üyelerine açıktır; giriş yapmamış kullanıcı giriş sayfasına gider.
- Program sayfasındaki devam kutusu, paneldeki devam kartıyla aynı açıklamayı kullanır (devamsızlık riski).
