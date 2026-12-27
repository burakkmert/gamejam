# Sürüm notları

Biçim: her sürümde eklenenler, değişenler ve düzeltilenler. Tarihler yayın tarihidir.

## Yayımlanmadı

### Eklenenler
- `npm run demo:password` (`-- --env .env.canli`): canlıdaki demo hesapların şifresini değiştirir. Yeni şifre terminalde gizli olarak iki kez sorulur, ekrana, loga ve denetim kaydına yazılmaz; en az 10 karakter, harf ve rakam ister, README'deki varsayılan şifreyi reddeder. Yalnızca örnek verinin açtığı hesaplara dokunur (adres listesi `prisma/seed-accounts.ts`; seed de hesapları bu listeden açar), açık oturumlarını kapatır, gerçek yönetici hesabını ve başka hiçbir hesabı değiştirmez; `yeni@gamejam.local` ilk girişte yine şifre değiştirmek zorundadır. Ardından `.env.canli`'deki `DEMO_PASSWORD`'ü günceller. Denetim kaydı: `user.demo_password_changed_cli` (yalnızca hesap sayısı).
- Testler yalnızca yerel servislere bağlanır (`tests/guard/local-only.ts`): Vitest ve Playwright başlamadan önce veritabanı, depo, e-posta ve test adreslerine bakar; biri yerel değilse (ör. canlı Supabase, Gmail SMTP) testler hiç başlamadan durur. Uçtan uca testlerde `next start`'ın kendiliğinden yüklediği `.env*` dosyaları da denetlenir. Hata iletisi yalnızca değişkenin adını ve sunucu adını yazar.
- Doğrulama ekranında (`/eposta-bekleniyor`) gönderen adres ve "Mail birkaç dakika içinde gelmezse spam klasörüne bakın. Birden fazla mail geldiyse en sonuncusundaki bağlantıyı kullanın." notu; aynı not "Tekrar gönder"den sonra ve şifre sıfırlama isteğinden sonra da görünür.
- Canlı adres README'de: https://gamejam-site.vercel.app (oyunlar https://gamejam-oyun.vercel.app). Canlıdaki demo hesapların şifresi README'deki değildir, ayrıca verilir.
- Vercel (Hobby) + Supabase yayını (`docs/deployment.md`, önerilen kurulum): `vercel.json` (bölge `fra1`, yalnızca `main` yayınlanır), sertifika yazı tipleri fonksiyon paketine eklenir (`outputFileTracingIncludes`), `supabase/setup.sql` (üç özel kova, tabloların Supabase'in herkese açık API'sinden kapatılması), `supabase/cron.sql` (pg_cron + pg_net ile dakikada bir `/api/cron/jobs`, anahtar Vault'ta).
- Doğrudan yükleme: dosyalar tarayıcıdan depoya, kısa süreli imzalı adresle gider (`/api/yukleme/hazirla`; Supabase'te imzalı yükleme adresi, yerelde S3 imzalı PUT). Yetki, hız sınırı, kota, boyut ve alan sunucuda denetlenir; dosya önce özel kovanın `tmp/` önekine gider, form gönderilince içerik imzası, tür, boyut, kota ve virüs taramasından geçmeden kullanılmaz; geçici dosya her durumda silinir, kullanılmayanları zamanlanmış iş siler (`PendingUpload`, migrasyon `20261227120000_vercel_yayin`). CSP `connect-src` yalnızca yükleme kökenine açılır.
- E-posta sonradan açılabilir: `SMTP_HOST` ya da `MAIL_FROM` boşken site derlenir ve açılır; e-postalar kuyrukta deneme hakkı harcamadan bekler, ekranda "gönderildi" yerine "e-posta gönderimi henüz açılmadı" yazar. SMTP girilip yeniden yayınlanınca gider; bağlantısının süresi dolmuş olanlar gönderilmez (`EmailMessage.expiresAt`), kişi yenisini ister. Şifre sıfırlama e-postası da kuyruktan gider.
- Yönetim → E-posta durumu (`/yonetim/eposta`, yalnızca sistem yöneticisi): gönderim açık mı, sunucu, kullanıcı, gönderen, şifre girilmiş mi (şifre gösterilmez), kuyruk özeti ve "Test maili gönder".
- `npm run admin:create`: ilk sistem yöneticisini oluşturur; e-posta ve adı sorar, şifreyi gizli okur, hesap doğrulanmış açılır.
- Doğrulama ekranı (`/eposta-bekleniyor`): kayıttan sonra ve e-postası doğrulanmamış hesapla girişte, bütün rollerde açılır. "Doğrulama mailine ulaşamadım" düğmesi "Tekrar gönder" ve "Kişisel e-postamla devam et" seçeneklerini açar. Doğrulama e-postası hesapla aynı transaction'da kuyruğa yazılır; gönderim hata verse de hesap kalır ve bu ekran açılır (son gönderim başarısızsa ekran söyler). Panelde de ekrana bağlantı var.
- Kişisel e-postamla devam et: kişisel adres istenir, doğrulama oraya gider, sonraki girişler bu adresle yapılır. Öğrenciden ayrıca öğrenci numarası istenir; ilk yazdığı okul adresi ve numara "doğrulanmadı" olarak saklanır (`User.schoolEmail`, `User.claimedStudentNumber`; migrasyon `20261225120000_kisisel_eposta`). Formu baştan doldurmak gerekmez. Yalnızca e-postası doğrulanmamış hesapta, kaydı yapan oturumdan şifresiz ya da doğru şifreyle; eski doğrulama ve şifre sıfırlama bağlantıları geçersiz olur, diğer oturumlar kapanır, yeni adres doğrulanmadan hesap doğrulanmış sayılmaz. Kişi ve IP başına saatlik sınır; denetim kaydı `account.verification_email_changed` (yalnızca alan adları). Çakışma mesajı başkasının hesabı olup olmadığını söylemez. Başkası bir öğrencinin okul adresiyle kayıt olup kişisel adrese geçerse okul adresi giriş adresinden çıkar; gerçek sahibi normal yoldan kayıt olabilir.
- Bu öğrenci "öğrenciliği doğrulanmadı" sayılır ve her etkinliğe transkriptle başvurabilir. Organizatör başvuru listesinde rozet, başvuru ekranında uyarı görür; transkripti inceleyip "Öğrenciliği doğrula" ya da "Öğrenciliği reddet" der. Doğrulanmadan kabul, asil ya da yedek yapılamaz (sunucuda; elle karar, sıralamayı uygulama ve yedekten otomatik davet). Denetim kayıtları: `application.student_verified`, `application.student_rejected`.

### Değişenler (teslim hazırlığı)
- Belgeler canlı Vercel (Hobby, `fra1`) + Supabase yayınına uyduruldu: mimari (canlı ortam, pg_cron, `after()`), kurulum (Vercel'de migrasyon kendiliğinden çalışmaz, birleştirmeden önce elle uygulanır; Docker adımları ayrı başlıkta), yedekleme (canlı Supabase yedeği ve doğrulaması), bilinen sınırlılıklar (fonksiyon kopyası başına bellek sınırı, canlıda virüs taraması yok, 4,5 MB gövde sınırı, Supabase ücretsiz plan), tehdit analizi, güvenlik ve dosya güvenliği.
- Test raporu bugünkü kodla yeniden üretildi: 767 test, 0 başarısız, 24/24 kabul testi. Yük testi oturum isteyen eğitim programı yerine oyun salonunu ölçer (oturumsuz istek programda giriş sayfasına yönleniyordu).
- Güvenlik raporu yenilendi: `npm audit` 0 açık; başlık, yetki, zamanlayıcı anahtarı, oyun kökeni ve köken denetimi canlıda ölçüldü (yalnızca okuma ve reddedilen istekler); hız sınırı yerel üretim derlemesinde; git geçmişinde canlı anahtar taraması temiz. Yeni kalan riskler: canlıda `Cache-Control: public, max-age=0` (Vercel varsayılanı) ve commit yazar adresi.

### Düzeltilenler
- Davet sayfası (`/davet`): cevap verilince "Katılıyorum" / "Katılamıyorum" düğmeleri ve "… kadar bildirin" cümlesi kalkar, yerine sonuç mesajı ve "Panele git" bağlantısı gelir. Önceden cevaptan sonra da düğmeler ve son tarih görünüyordu.
- Kullanılmış davet bağlantısı yeniden açılınca "geçersiz" yerine "Bu davet zaten cevaplandı" ve verilen cevap (katılım onayı ya da katılamama) yazar. Sunucu aynı bağlantıyla gelen ikinci cevabı bu iletiyle reddeder; durum, rol ve denetim kaydı değişmez. Bunun için token'ın özeti cevaptan sonra silinmez (tek kullanım başvuru durumuyla sağlanır; ret, yedek ya da süre dolunca özet yine silinir). Veritabanı değişikliği yok.
- Kişisel e-postayla devam eden öğrencinin öğrenciliği bir başvuruda onaylandıysa o etkinliğin başvuru sayfasında sarı "öğrenciliğiniz doğrulanmadı" uyarısı yerine "Öğrenciliğiniz bu etkinlik için onaylandı." yazar. Panel de gerçek durumu gösterir: onaylanan etkinlikler listelenir, sarı uyarı yalnızca onay bekleyen başvuru varsa ya da hiç onay yoksa görünür. Onaylanmamışsa uyarı aynen kalır.
- Canlı ortam dosyasının adı `.env.production.local` yerine `.env.canli`: Next.js o adı yerelde `next build` / `next start` sırasında kendiliğinden yüklüyordu; uçtan uca testlerin yerel sunucusu canlı Supabase anahtarlarını alıp dosyaları canlı depoya yüklüyordu (testler başarısız oluyordu; canlı depodaki geçici dosyalar silindi, canlı veritabanı ve e-posta etkilenmedi).
- Yerelde doğrulama e-postası Mailpit'te görünmüyordu: Mailpit kapsayıcısının kalıcı diski yoktu, Docker ya da bilgisayar yeniden başlayınca kuyrukta "gönderildi" görünen e-postalar Mailpit'ten siliniyordu (yerel kuyruk ve cevaptan sonraki gönderim doğru çalışıyordu: son 93 e-postanın hepsi 1 saniye içinde gitmişti). Mailpit artık `mail-data` biriminde saklar; belgeler Mailpit'in `MAIL_UI_PORT` ile değişen adresini söyler.
- E-postanın gönderim sırası (`sendAfter`) uygulamanın saatiyle yazılır; veritabanının varsayılanına (veritabanı sunucusunun saati) bırakılmaz. Veritabanı saati ileri giderse cevaptan hemen sonraki gönderim e-postayı atlayabiliyordu.

### Değişenler
- E-postalar spam'e daha az benzer (Gmail'de doğrulama e-postası spam'e düşüyordu): konuda her zaman "Game Jam Platformu" geçer; metnin sonunda kimin (Game Jam Platformu, Balıkesir Üniversitesi Bilgisayar Mühendisliği), hangi siteden ve neden gönderdiği yazar; HTML sürümü düz metinden üretilir, iki sürüm aynı içeriği taşır ve bağlantılar HTML'de de tam adresiyle görünür (`src/lib/mail/compose.ts`). Doğrulama ve şifre sıfırlama e-postaları neden geldiğini ve birden fazla e-posta geldiyse en sonuncusunun geçerli olduğunu söyler. Gönderen adres değişmedi (`MAIL_FROM`, SMTP hesabıyla aynı). Şablonlardaki elle yazılmış HTML kaldırıldı; HTML kaçışı testleri gönderilen son HTML'e taşındı.
- HTML5 oyun dosyaları akış olarak gönderilir (Vercel'in 4,5 MB yanıt sınırı akışlı yanıtlara uygulanmaz). Oyun adresinde (`GAMES_ORIGIN`) yalnızca `/oyun-dosyasi` sunulur; ana sitenin sayfaları, formları ve API'si orada 404 döner.
- İstemci IP'si Vercel'de `X-Vercel-Forwarded-For`'dan okunur. Veritabanı havuzu Vercel'de küçük (3) ve `attachDatabasePool` ile askıya alınmadan önce boştaki bağlantıları kapatır.
- GitHub'daki "Zamanlanmış işler" iş akışının otomatik zamanlaması kapatıldı (yalnızca elle); canlıda Supabase pg_cron çağırır.
- Kayıt formunda kişisel e-posta seçeneği yok: öğrenci okul e-postasıyla, eğitmen, jüri ve ekip kendi e-postasıyla kayıt olur; doğrulama önce o adrese gider. Kayıttan sonra panel yerine doğrulama ekranı açılır.
- Etkinlik ayarlarındaki "Kişisel e-postayla başvuruya izin ver" kaldırıldı; ikinci yol her zaman açık. (Veritabanı: migrasyon `20261226120000_eposta_ikinci_yol` yalnızca bu ayar sütununu siler ve `Session.viaRegistration` ekler; hesaplar, beyanlar ve başvurular değişmez. Önceki sürümde kayıt formundan kişisel e-postayla açılmış hesaplar aynı şekilde çalışmaya devam eder.)
- Beyan edilen okul adresi hiçbir yerde doğrulanmış gibi gösterilmez: doğrulama ekranı, profil, panel, başvuru formu ve Kullanıcılar listesi "doğrulanmadı" der. E-posta doğrulama mesajı bu hesaplarda sonraki adımı anlatır.

## 1.1.0 — 2026-12-25

### Eklenenler
- Ekip kaydı: `/kayit` sayfasında "Öğrenciyim" ya da "Eğitmen, jüri veya ekiptenim" seçilir. Ekip kaydı her geçerli e-postayla yapılır; kişi istediği rolü ve yayındaki bir etkinliği seçer. Hesap açılır, e-posta doğrulanır ama rol verilmez: istek "onay bekliyor" olarak kaydedilir. Sistem yöneticisi Kullanıcılar sayfasında, organizatör etkinliğin Roller sayfasında onaylar ya da reddeder; organizatör rolünü yalnızca sistem yöneticisi onaylar. Kayıtta IP başına saatlik sınır var. (Veritabanı: `RoleRequest` tablosu, migrasyon `20261224120000_rol_istekleri`.)
- Davetle hesap açma: eğitmen, yardımcı eğitmen, jüri ve organizatörün hesabını sistem yöneticisi (Kullanıcılar sayfası) ya da organizatör (etkinliğin Roller sayfası) davetle açar. Kişi, e-postadaki 72 saat geçerli, tek kullanımlık bağlantıda (`/hesap-ac`) şifresini belirler. Bekleyen davetler listede "Davet bekliyor" görünür ve yeniden gönderilebilir. Davet bekleyen kişi şifresini sıfırlama bağlantısıyla belirlerse e-postası doğrulanmış sayılır ve davet bağlantıları geçersiz olur.
- Kritik işlem onayı: geri dönüşsüz düğmeler önce ne olacağını anlatan bir pencere açar ve "Vazgeç" / "Evet" sorar (`<dialog>`; klavye, Esc, odak dönüşü ve ekran okuyucu destekli, tarayıcının `confirm()` penceresi kullanılmaz). Kapsam: silme ve kaldırma düğmelerinin hepsi, arşivleme, rol kaldırma, takımdan çıkarma, duyuru ve belge iptali, davet ve rol isteği reddi, hesap pasifleştirme, jüri puanını onaylama, seçim sonuçlarını uygulama, oyun sürümünü kesinleştirme, hakediş onayı ve ödendi işareti. Sunucudaki yetki ve doğrulama aynı.
- Yükleme ilerlemesi: dosya yüklenen bütün formlarda (başvuru transkripti, galeri, eğitim materyali, oyun sürümü ve görselleri, takım logosu, belge şablonu, sponsor logosu, tema görselleri) yüzde gösteren ilerleme çubuğu. Yüzde tarayıcının gerçek yükleme olayından gelir. Form `/api/yukleme` adresine gider; bu adres formun kendi server action'ını çağırır, böylece oturum, yetki, kota, dosya denetimi ve hız sınırı aynen uygulanır; ayrıca Origin başlığı denetlenir. JavaScript yokken form eskisi gibi doğrudan gönderilir.
- Google Cloud Run + Supabase yayını (önerilen kurulum, `docs/deployment.md`): `cloudbuild.yaml` imajı derleyip `europe-west1` Artifact Registry'ye gönderir; `scripts/gcp-yayin.sh` Cloud Shell'de aynı imajla `gamejam` ve `gamejam-oyun` servislerini yayınlar, `/api/health` denetler ve son iki imaj dışındakileri siler; `.gcloudignore` gizli dosyaları ve büyük klasörleri dışarıda tutar. Bulutta hiçbir şey kurulmadı; yalnızca kod ve belge.
- `BACKGROUND_JOBS="cron"`: e-postalar (davet, rol isteği, doğrulama dahil) ve GitHub özeti yenilemesi cevaptan sonra değil yalnızca `/api/cron/jobs` ile işlenir. Değişken yoksa davranış aynı. Zamanlanmış işlerin listesi tek yerde (`modules/jobs/scheduled.ts`); uç nokta ve `npm run jobs:run` onu çağırır.
- `DB_POOL_MAX`: veritabanı bağlantı havuzunun üst sınırı; boşsa sürücünün varsayılanı.
- Canlıda (`APP_URL` https) `gamejam.local` ve alt alan adlarına SMTP'den e-posta gönderilmez; e-postalar ekranında neden olarak "Demo adresi, gönderilmedi." görünür ve kendiliğinden yeniden denenmez. Veritabanı şeması değişmedi.
- Örnek veri koruması: veritabanı yerel değilse (localhost / 127.0.0.1 dışında) ve `DEMO_PASSWORD` boş ya da README'deki varsayılansa `npm run db:seed` hiçbir şey yazmadan durur ve nedenini söyler.

### Değişenler
- 10 MB'tan büyük yüklemeler: `proxy.ts` yüzünden Next.js istek gövdesini 10 MB'ta kesiyordu; sınır server action sınırıyla aynı, 30 MB oldu (`experimental.proxyClientMaxBodySize`).
- S3 istemcisi (uygulama ve yedekleme betikleri) ortak ayardan kurulur (`lib/storage/s3-config.ts`): sağlama toplamı yalnızca gerektiğinde hesaplanır ve doğrulanır (`WHEN_REQUIRED`), uç nokta yol içerebilir (Supabase: `…/storage/v1/s3`).
- Docker imajının iki aşamasına da `openssl` ve `ca-certificates` kuruldu (Prisma ve TLS bağlantıları için).
- Etkinlik teması alt sayfalarda: başvuru, program, galeri, sonuçlar, takım ve jam sayfalarının başlığında etkinliğin logosu, rengi ve başlık yazı tipiyle bir şerit var (etkinlik sayfasına döner). Tema okuma (`modules/events/theme-loader.ts`) ve CSS değişkenleri (`modules/events/theme-style.ts`) ana sayfayla ortak. Ziyaretçi her zaman etkinliğin yayınlanmış tema sürümünü görür; arşivlenen etkinlik kendi sürümüyle kalır; yazı rengi kontrast kuralıyla seçilir.
- Ekranlar giriş yapan kişinin rolüne göre: panelin en üstünde her rolün işi belirgin kartlarla durur (yönetici, organizatör, eğitmen ve yardımcı, jüri, katılımcı, başvuru sahibi, onay bekleyen); birden fazla rolü olan hepsini görür. "Oyuncu Paneli" adı yalnızca öğrencide kaldı; diğerlerinde role uygun ad var (Yönetim Paneli, Eğitmen Paneli, Jüri Paneli…). Üst menü, telefon menüsü ve ana sayfadaki oda: "Oyuna Katıl" ve "Oyununu Teslim Et" yalnızca ziyaretçi ve öğrencide; görevlilerde aynı yerde rolün ana işi (Yönetim, Eğitimlerim, Değerlendirme, Rol İsteğim). Profilde öğrenci numarası yalnızca öğrencide görünür; gizliyken gönderilen değer yok sayılır, kayıtlı değer silinmez. Görevli başvuru formu ve "Başvur" düğmesi görmez. Yetki kontrolleri değişmedi.
- Kayıt sayfasındaki davet cümlesi "davetle de açabilir" oldu (artık ekip de kendisi kaydolabilir). E-posta doğrulama mesajı role göre.
- Oyun odası arayüzünün temeli: Archivo yazı tipi, neon yeşil ve lacivert renkler, açık ve koyu temada yeni üst menü.
- Menü ve oda adları: Oyuna Katıl, Görev Haritası, Oyun Salonu, Kupa Odası, Anı Duvarı, Kayıtlı Oyunlar. Adresler aynı kaldı.
- Giriş sayfası öğrenci, eğitmen, jüri ve organizatörün aynı yerden girdiğini; kayıt sayfası eğitmen ve jüri hesaplarının davetle açıldığını söyler. E-posta kuyruğu, gönderimden hemen önce metni tamamlayabilir (davet bağlantısı kuyrukta saklanmaz).
- Üst menü oyun konsolunun ön yüzü oldu: bağlantılar piksel resimli kasetler, bulunulan sayfanın kaseti yuvaya oturur, alttaki ışık şeridi etkinliğin aşamasına göre renk değiştirir. Logo bardan kalktı; geri sayım ana sayfada TV'nin üstündeki saate taşındı. Telefonda menü kaset tepsisi olarak açılır.

### Kaldırılanlar
- Ana sayfa oyun odasına geçtiğinden beri hiçbir yerden çağrılmayan eski stüdyo dosyaları: stüdyo sahnesi, paralaks, sahne çizimi, `studio.css`, oda arka planı ve arşiv odası çizimi. 404 sayfasının kampüs çizimi ve arşiv sayaçları kullanıldığı için kaldı.

### Belgeler
- README ve `docs/design.md` oyun odası arayüzünü anlatıyor (eski "oyun stüdyosu" anlatımı kaldırıldı).
- `docs/security-report.md` ve `docs/test-report.md` bu sürümün commit'iyle yeniden çalıştırılan test, `npm audit` ve ölçüm sonuçlarını içeriyor; geçmişte artık bulunmayan commit ve dal adları kaldırıldı.
- Belgeler kodla karşılaştırıldı: `api.md` (yükleme ucu, CSRF), `architecture.md` (zamanlanmış işler), `testing.md` (test kapsamı), `threat-model.md`, ER diyagramında eksik `RateLimitHit`.

### Düzeltilenler
- Zamanlanmış iş üst üste çalıştığında iki davetin süresi aynı anda dolarsa iki çalıştırma aynı yedeği seçebiliyor, biri çakışma alınca boşalan yer davetsiz kalıyordu; artık sıradaki yedeği dener (kontenjan doluysa durur).
- Yetki matrisi testi Windows'ta satır sonları yüzünden düşüyordu; metin dosyaları artık her sistemde LF ile açılır.

## 1.0.2 — 2026-12-23

### Eklenenler
- Yoklama süreleri etkinlik ayarlarından değiştirilir: kaç dakika sonra "geç" sayılacağı, QR yoklamanın ne zaman açılıp kapanacağı. Önceden kodda sabitti; varsayılanlar aynı kaldı.

### Düzeltilenler
- Sunucu gönderim sırasında kapanırsa "Gönderiliyor" durumunda kalan e-posta 15 dakika sonra yeniden denenir; panelden de yeniden gönderilebilir.
- Belgelerdeki, bitmiş özellikler için "eklenecek" diyen cümleler güncellendi.

## 1.0.1 — 2026-12-23

### Eklenenler
- Güvenlik raporu (`docs/security-report.md`): denetim yöntemi, bulgular, canlı ölçümler, OWASP Top 10 eşlemesi.
- Sayfalama: bildirimler, galeri, e-posta gönderim kaydı ve sertifika listesi. Önceden en yeni 100, 60 ve 200 kayıtla sınırlıydı, eskilere ulaşılamıyordu.

### Düzeltilenler
- Güvenlik: Prisma CLI'nin bağımlılığı `mysql2` yamalı sürüme sabitlendi (`npm audit` 0 açık).

## 1.0.0 — 2026-12-20

İlk tam sürüm: yönergedeki bütün modüller, 24 kritik kabul testi, belgeler ve canlıya alma hazırlığı.

### Eklenenler
- **Test altyapısı**
  - Kritik kabul testleri KT-01…KT-24: gerçek PostgreSQL üzerinde, servis katmanında.
  - Playwright ile uçtan uca testler: masaüstü ve telefon görünümü, her sayfada WCAG 2.1 AA taraması, açık ve koyu temada.
  - Ölçümlü eş zamanlı başvuru ve teslim testi, HTTP yük testi.
  - Otomatik test raporu (`docs/test-report.md`).
- **Veri saklama ve silme işi:** süresi dolan transkript, telefon, özel notlar, eski e-postalar,
  bağlantılar ve bildirimler silinir.
- **Yedekleme ve geri yükleme:** veritabanı ve dosya deposu, özet doğrulamalı. CI'da her gönderimde tatbikat yapılır.
- **Canlıya alma:**
  - Türkçe 404 ve hata sayfaları;
  - sağlık kontrolü ucu (`/api/health`);
  - Dockerfile;
  - zamanlanmış işler iş akışı.
- **Belgeler:** README, mimari ve teknoloji gerekçeleri, kurulum ve canlıya alma, API, tehdit analizi,
  veri saklama, yedekleme, bilinen sınırlılıklar.
- **Erişilebilirlik:** etkinlik tema renkleri üzerindeki yazı rengi otomatik seçilir (beyaz ya da koyu,
  hangisi okunaklıysa). Uyarı yalnızca hiçbir yazı rengi okunaklı kalmıyorsa çıkar.

### Düzeltilenler
- **Eş zamanlı sürüm yükleme:** çok sayıda takım aynı anda yükleyince işlemler zaman aşımına düşüyordu.
  Kilit tutan işlem ikinci bir veritabanı bağlantısı bekliyordu, havuz tükeniyordu.
- **Güvenlik, IP adresi:** istemci adresi `X-Forwarded-For` zincirinin ilk değerinden alınıyordu.
  Saldırgan her denemede farklı adres yazarak IP başına giriş ve oy sınırını atlatabiliyordu.
- **Güvenlik politikası (CSP):** imzalı depo bağlantısından gelen galeri ve arşiv fotoğraflarını engelliyordu.
- **Kontrast:** arşiv rafındaki ve tema renkli düğmelerdeki yazılar yetersiz kontrastlıydı.
- **Logo bağlantısı:** görünen yazıyla erişilebilir adı uyuşmuyordu.

## 0.9.0 — 2026-12-19

### Eklenenler
- **Profil ve kullanıcı yönetimi:** sayfalı liste, hesap pasifleştirme. Kendini ya da son yöneticiyi
  pasifleştirme engellenir.
- **Devamsızlık uyarısı:** katılımcı paneli, organizatörün devam listesi ve e-posta hatırlatması.
- **Tekrar başvuru raporu:** önceki yıllarda başvuran, reddedilen ve katılan öğrenciler.
- **Çalışma alanları:** kapasiteli salonlar ve takımların dağıtımı.
- **Eğitim takvimi:** liste ve ay görünümü, `.ics` dışa aktarma.
- **Güvenlik:**
  - her istekte güvenlik başlıkları (CSP, HSTS, çerçeve engeli);
  - IP başına istek sınırı;
  - CI'da bağımlılık açığı ve sızan anahtar taraması;
  - Dependabot.

### Değişenler
- **Arayüz:**
  - Akan oda geçişleri: odaya yakınlaşarak girme, geri çekilerek çıkma.
  - Ofis binasının çevresine kampüs manzarası eklendi; arşiv odası zenginleştirildi.
  - Okul logosu ile oyun kolu işareti yan yana.
  - Giriş ve kayıt sayfaları yeniden tasarlandı.
  - Telefon düzeni: odalar hamburger menüde.

## 0.8.0 — 2026-12-18

### Eklenenler
- **Takım ve jam:** takım üretimi ve değişiklik kaydı, gizli jam teması, süre uzatma, görev panosu, devlog, destek talepleri.
- **Oyun teslimi:** sürüm geçmişi, kesinleştirme, yayın. HTML5 oyunlar ayrı kökende, kum havuzunda çalışır.
- **Jüri:** dinamik kriterler, değiştirilemez değerlendirme, sonuçlar, ödüller, halk oylaması.
- **İletişim ve belgeler:**
  - hedefli duyurular ve bildirimler;
  - düzenlenebilir e-posta şablonları, hatırlatmalar;
  - QR doğrulamalı sertifikalar.
- **Galeri:** beğeni, yorum, etiket, moderasyon, canlı duvar. WebP küçük görseller, ClamAV taraması.
- **Yönetim:** bütçe, envanter, ikram planı, organizatör görevleri, istatistik paneli (CSV/PDF).
- **Ana sayfa:** çok katlı, etkileşimli piksel stüdyo. Açık ve koyu tema.

## 0.5.0 — 2026-12-17

### Eklenenler
- **Etkinlik yönetimi:** aşamalar, dinamik ayarlar, sürümlü tema.
- **Kayıt ve başvuru:** öğrenci kaydı, dinamik başvuru formu, güvenli dosya yükleme, e-posta kuyruğu.
- **Seçim:** aday değerlendirme, sıralama, kontenjan korumalı kabul, yedekten otomatik davet.
- **Eğitim kampı:** program, materyaller, soru-cevap, imzalı QR ve elle yoklama, devam oranı.
- **Hakediş:** ücret tarifeleri, değiştirilemez hakediş ve düzeltme kayıtları, yaratıcı girdiler.

## 0.1.0 — 2026-12-16

### Eklenenler
- Çekirdek veri modeli: kimlik, etkinlik, roller, tema, dosya, denetim kaydı.
- Argon2id şifre özeti, oturum yönetimi (token özeti, güvenli çerez).
- Giriş ve çıkış, hatalı giriş sınırı.
- Merkezi yetkilendirme ve yetki matrisi.
- Şifre değiştirme, ilk girişte zorunlu değişiklik, e-postayla sıfırlama.
- Örnek etkinlikler ve demo hesaplar. CI: lint, tip kontrolü, testler.
