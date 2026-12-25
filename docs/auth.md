# Kimlik doğrulama ve oturum yönetimi

Oturum yönetimi hazır bir kütüphane yerine projede yazılmıştır. Böylece her adım açıkça görülebilir ve test edilebilir.

## Akış

1. Kullanıcı e-posta ve şifresiyle giriş yapar. Şifre, veritabanındaki argon2id özetiyle karşılaştırılır (`src/lib/auth/password.ts`).
2. Doğruysa 256 bitlik rastgele bir **token** üretilir (`tokens.ts`).
3. Token'ın kendisi tarayıcıya çerez olarak gönderilir; veritabanına yalnızca **SHA-256 özeti** yazılır (`Session.id`).
4. Sonraki her istekte çerezdeki token özetlenir ve veritabanında aranır (`session.ts → validate`).
5. Oturum süresi dolmuşsa ya da hesap pasifleştirilmişse oturum silinir ve kullanıcı giriş sayfasına yönlendirilir.

## Güvenlik kararları

| Karar | Neden |
| --- | --- |
| Veritabanında token değil özeti | Veritabanı sızarsa bile ele geçen değerlerle oturum açılamaz. |
| Çerez `httpOnly` | Sayfaya enjekte edilen JavaScript (XSS) çerezi okuyamaz. |
| Çerez `sameSite=lax` | Başka bir siteden gönderilen form isteklerinde çerez gitmez (CSRF koruması). |
| Çerez canlıda `secure` | Çerez yalnızca HTTPS üzerinden gönderilir. |
| 30 gün, kayan süre | Aktif kullanıcı sürekli giriş yapmak zorunda kalmaz; kullanılmayan oturum kendiliğinden düşer. |
| Pasif hesapta oturum silinir | Hesabı pasifleştirilen kişi açık oturumunu kullanmaya devam edemez. |
| Şifre değişince diğer oturumlar kapanır | Şifresi çalınan kullanıcı şifreyi değiştirince saldırganın oturumu da düşer. |

## Kod yapısı

| Dosya | Görev |
| --- | --- |
| `tokens.ts` | Rastgele token üretimi ve özetleme |
| `session.ts` | Oturum kuralları; veritabanından bağımsız, birim testli |
| `session-store.ts` | Oturumların Prisma ile veritabanına yazılması |
| `server.ts` | Çerez okuma/yazma ve mevcut kullanıcıyı bulma |
| `password.ts` | argon2id şifre özeti |

`session.ts` veritabanını doğrudan çağırmaz, `SessionStore` arayüzünü kullanır. Testlerde bellekte çalışan sahte bir store verilir; uygulamada Prisma store'u kullanılır.

## Giriş ve çıkış

| Adres | İçerik |
| --- | --- |
| `/giris` | Giriş formu (`src/app/giris`) |
| `/panel` | Giriş yapan kullanıcının sayfası; etkinliklerdeki rollerini ve çıkış düğmesini gösterir |

Giriş adımları (`src/modules/auth/login.ts`):

1. E-posta küçük harfe çevrilir, boşlukları silinir; form zod şemasıyla doğrulanır.
2. Hatalı deneme sınırı kontrol edilir (aşağıda).
3. Kullanıcı bulunur ve şifre karşılaştırılır. Kullanıcı yoksa bile sahte bir özetle karşılaştırma yapılır; böylece cevap süresinden e-postanın kayıtlı olup olmadığı anlaşılamaz.
4. Kullanıcı yoksa da şifre yanlışsa da aynı mesaj verilir: "E-posta veya şifre hatalı."
5. Şifre doğru ama hesap pasifse giriş reddedilir ve hesabın pasif olduğu söylenir.
6. Başarılı girişte oturum açılır, çerez yazılır, kullanıcı `/panel` sayfasına yönlendirilir.

Çıkışta veritabanındaki oturum silinir ve çerez temizlenir. Yalnızca çerezi silmek yetmez: çerez kopyalanmışsa oturum hâlâ kullanılabilirdi.

## Hatalı giriş sınırlaması

Her giriş denemesi `LoginAttempt` tablosuna yazılır.

| Kural | Değer |
| --- | --- |
| Aynı e-posta için 15 dakikada en fazla hatalı deneme | 5 |
| Aynı IP adresi için 15 dakikada en fazla hatalı deneme | 20 |
| Başarılı girişten önceki hatalar | sayılmaz |

Sınır aşılınca doğru şifre girilse bile giriş reddedilir ve 15 dakika beklenmesi istenir. IP sınırı, tek bir adresten çok sayıda farklı hesabın denenmesine karşıdır.

## Korumalı sayfalar

İki katmanlı kontrol yapılır:

1. `src/proxy.ts`: oturum çerezi hiç yoksa sayfa çizilmeden `/giris` adresine yönlendirir.
2. `requireUser()` (`src/lib/auth/server.ts`): çerezdeki oturumu veritabanından doğrular; geçersizse `/giris` adresine yönlendirir.

Asıl güvenlik kontrolü ikincisidir. Birincisi yalnızca gereksiz sayfa çizimini önler.

## Şifre değiştirme

`/sifre-degistir` sayfasında mevcut şifre ve iki kez yeni şifre istenir.

- Yeni şifre en az 10 karakter olmalı, en az bir harf ve bir rakam içermeli, eskisiyle aynı olmamalı.
- Şifre değişince kullanıcının **diğer cihazlardaki** oturumları kapanır; şifreyi değiştirdiği cihazda oturum açık kalır.
- İşlem `AuditLog` tablosuna `user.password_changed` olarak yazılır.

## İlk girişte zorunlu şifre değişikliği

Organizasyon ekibinin geçici şifreyle oluşturduğu hesaplarda `mustChangePassword` alanı işaretlidir.

- Bu kullanıcı giriş yapınca doğrudan `/sifre-degistir` sayfasına gönderilir.
- Şifresini değiştirene kadar başka hiçbir korumalı sayfayı açamaz. Kontrol `requireUser()` içinde yapıldığı için her korumalı sayfada kendiliğinden geçerlidir.
- Demo hesabı: `yeni@gamejam.local`.

## E-postayla şifre sıfırlama

1. `/sifremi-unuttum` sayfasında e-posta girilir.
2. Adres kayıtlıysa ve hesap aktifse 256 bitlik bir token üretilir. Veritabanına (`AuthToken`) yalnızca özeti yazılır; token e-postadaki bağlantıda gider.
3. Kullanıcı bağlantıyı açar (`/sifre-sifirla?token=...`) ve yeni şifresini belirler.

| Kural | Neden |
| --- | --- |
| Adres kayıtlı olsun olmasın aynı cevap verilir | Hangi e-postaların sistemde olduğu öğrenilemez. |
| Bağlantı 60 dakika geçerlidir | Eski e-postalardaki bağlantılar işe yaramaz. |
| Bağlantı tek kullanımlıktır | Token kullanılırken `usedAt` alanı doldurulur. Bu işlem ve şifre değişikliği tek bir transaction içinde, `usedAt IS NULL` şartıyla yapılır; aynı bağlantı aynı anda iki kez gönderilse bile yalnızca biri başarılı olur. |
| Yeni bağlantı istenince eskiler geçersiz olur | Yalnızca en son gönderilen bağlantı çalışır. |
| Bir hesap için saatte en fazla 3 e-posta | Başkasının gelen kutusunun e-postayla doldurulması engellenir. |
| Sıfırlamadan sonra tüm oturumlar kapanır | Hesap ele geçirilmişse saldırganın oturumu da düşer. |
| Sayfada `referrer: no-referrer` ayarı var | Sayfadaki bir bağlantıya tıklanınca adresteki token başka sitelere sızmaz. |
| E-postadaki ad HTML olarak kaçışlanır | Kullanıcı adına yazılan kod e-postada çalışmaz. |

Yerelde e-postalar gerçekten gönderilmez; Mailpit yakalar ve http://localhost:8025 adresinde gösterir.

## Davetle hesap açma (öğrenci olmayanlar)

Eğitmen, yardımcı eğitmen, jüri ve organizatörün hesabını organizasyon ekibi davetle açabilir; kişi
kendisi de kaydolabilir (aşağıdaki "Ekip kaydı ve rol onayı"). Giriş herkes için aynı yerdendir (`/giris`).

1. **Davet eden:**
   - Sistem yöneticisi **Kullanıcılar** sayfasındaki "Kişi davet et" formunu kullanır (`/yonetim/kullanicilar`, `system.users.manage`). Formda ad soyad, e-posta ve isteğe bağlı olarak etkinlikle rol vardır.
   - Organizatör etkinliğin **Roller** sayfasını kullanır (`/yonetim/etkinlikler/[slug]/roller`, `event.roles.assign`). Girilen e-postanın hesabı varsa bugünkü gibi yalnızca rol atanır. Hesap yoksa ad soyad istenir; hesap açılır, rol verilir ve davet gider.
2. **Tek işlem:** hesap (şifresiz), rol ataması, davet e-postasının kuyruğa yazılması ve işlem kayıtları (`user.invited`, `event.role_assigned`) tek transaction'dadır.
3. **E-posta:** kişiye 72 saat geçerli, tek kullanımlık bir bağlantı gider: `/hesap-ac?token=…`. (`/davet` katılım onayı için kullanılır.)
4. **Şifre belirleme:** kişi şifresini bağlantıda belirler. Şifre kuralları şifre sıfırlamayla aynıdır. O ana kadar hesabın şifresi yoktur ve giriş yapılamaz. Şifre belirlenince e-posta doğrulanmış sayılır ve işlem kaydına `user.invite_accepted` yazılır.

| Kural | Neden |
| --- | --- |
| Token `ACTIVATION` türünde, veritabanında yalnızca SHA-256 özeti | Veritabanı sızsa bile bağlantı üretilemez. |
| Bağlantı e-posta kuyruğuna yazılmaz | Kuyruktaki metinde yalnızca `{{DAVET_BAGLANTISI}}` yer tutucusu durur. Token, e-posta gönderilmeden hemen önce üretilir ve yerine konur (`modules/accounts/invite-send.ts`). Böylece kuyruk tablosunda da ham token bulunmaz. |
| Yeni bağlantı üretilince eskiler geçersiz olur | Bu, yeniden gönderimde ve kuyruğun yeniden denemesinde de geçerlidir; yalnızca en son giden bağlantı çalışır. "Daveti yeniden gönder" eski bağlantıyı hemen kapatır. |
| Bir kişiye saatte en fazla 3 davet e-postası (ilk davet dahil) | Başkasının gelen kutusu doldurulamaz. |
| Bağlantı ve şifre ekranda gösterilmez | Yalnızca e-postayla gider; davet eden kişi bile göremez. |
| Bağlantı tek kullanımlıktır | Şifre belirleme `usedAt IS NULL` ve `passwordHash IS NULL` şartıyla tek transaction'da yapılır. Aynı bağlantı iki kez gönderilse bile yalnızca biri başarılı olur. |
| Davet sistem yöneticisi oluşturmaz | Yalnızca `ASSIGNABLE_ROLES` verilebilir: organizatör, eğitmen, yardımcı eğitmen, jüri. Katılımcı ve başvuru sahibi rolleri başvuru sürecinden gelir. |
| Organizatör yalnızca kendi etkinliğindeki kişinin davetini yeniden gönderebilir | Başka etkinliklerdeki kişiler için "bulunamadı" cevabı verilir. |
| Kullanıcılar sayfasında var olan e-posta reddedilir | Var olan hesaba rol, Roller sayfasından atanır. |
| Davet bekleyen kişi "Şifremi unuttum" ile de şifre belirleyebilir | Sıfırlama bağlantısı da e-postaya gider. Şifre belirlendiği transaction'da e-posta doğrulanmış sayılır ve kullanılmamış davet bağlantıları geçersiz olur. Kuyrukta bekleyen davet e-postası artık gönderilmez ve yeni bağlantı üretmez. Kullanıcı satırı kilitlendiği için aynı anda davet bağlantısıyla şifre belirlenirse ikisinden yalnızca biri geçer. Davet beklemeyen hesaplarda sıfırlama değişmez. |

Bekleyen davetler, Kullanıcılar ve Roller listelerinde "Davet bekliyor" olarak görünür ve oradan yeniden
gönderilebilir. Sayfa ve sorgu dosyaları: `src/app/hesap-ac/`, `src/modules/accounts/invite.ts`. Veritabanından
bağımsız kurallar `invite-rules.ts` dosyasındadır (birim testli).

## Ekip kaydı ve rol onayı

`/kayit` sayfasında önce seçim yapılır:

- **Öğrenciyim:** bugünkü kural. Yalnızca yayındaki etkinliklerin izin verdiği üniversite öğrenci e-postası kabul edilir.
- **Eğitmen, jüri veya ekiptenim:** her geçerli e-posta kabul edilir. Kişi istediği rolü (eğitmen, yardımcı eğitmen,
  jüri, organizatör) ve yayındaki bir etkinliği seçer.

Ekip kaydında hesap açılır ve doğrulama e-postası gider (öğrenci kaydıyla aynı bağlantı). İstenen rol **verilmez**;
`RoleRequest` tablosuna `PENDING` ("onay bekliyor") olarak yazılır ve işlem kaydına `role_request.created` düşer.
Hesap, istek ve doğrulama e-postası tek transaction'dadır.

| Kural | Neden |
| --- | --- |
| İstek onaylanana kadar hiçbir yetki yoktur | Rol formdan gelir; formu herkes doldurabilir. Yetkiler yalnızca `EventRoleAssignment` kayıtlarından hesaplanır. |
| İstenebilecek roller yalnızca `ASSIGNABLE_ROLES` | Katılımcı ve başvuru sahibi rolleri başvuru sürecinden gelir; sistem yöneticisi hiçbir yoldan istenemez. |
| E-postası doğrulanmamış istek onaylanamaz (reddedilebilir) | Adresin kişiye ait olduğu kanıtlanmadan rol verilmez. |
| Sistem yöneticisi her isteği, organizatör yalnızca kendi etkinliğindekileri karara bağlar | Yönetici **Kullanıcılar** sayfasında (`system.users.manage`), organizatör etkinliğin **Roller** sayfasında (`event.roles.assign`) görür. Başka etkinliğin isteği için "bulunamadı" denir. |
| Organizatör rolü isteğini yalnızca sistem yöneticisi karara bağlar | Bir organizatör kendi yetkisinde başka organizatör yaratamaz. |
| Onayda rol ataması, isteğin durumu, işlem kayıtları (`event.role_assigned`, `role_request.approved`) ve kişiye giden e-posta tek transaction'dadır | Yarım kalan onay olmaz. İstek `status = PENDING` şartıyla güncellenir; iki kişi aynı anda karar verirse yalnızca biri geçer. |
| Ret de e-postayla bildirilir ve kaydedilir (`role_request.rejected`) | Kişi isteğinin sonucunu panelinde ve e-postada görür. |
| Kayıtta IP başına saatte 5 deneme (öğrenci ve ekip kaydı birlikte) | Toplu hesap açma engellenir. IP bilinmiyorsa (vekil sunucusuz yerel çalışma) sınır uygulanmaz; tek ortak sayaç herkesi kilitlemesin diye. |
| Etkinliğe başvuru kuralı değişmedi | Başvuru yine yalnızca etkinliğin öğrenci e-posta alan adıyla yapılır; ekip kaydı bu kuralı aşmaz. |

Kod: `src/modules/accounts/register.ts` (kayıt), `role-requests.ts` (listeleme, onay, ret) ve veritabanından bağımsız
kurallar `role-request-rules.ts` (birim testli). Ekranlar: `src/app/kayit/`, `src/app/yonetim/role-request-list.tsx`.

## Doğrulama ekranı ve kişisel e-postayla devam

Kayıttan sonra ve e-postası doğrulanmamış hesapla girişte (bütün rollerde) `/eposta-bekleniyor` açılır. Ekranda
doğrulamanın gittiği adres ve **Doğrulama mailine ulaşamadım** düğmesi vardır; düğme **Tekrar gönder** ve
**Kişisel e-postamla devam et** seçeneklerini açar. Doğrulama e-postası hesapla aynı transaction'da kuyruğa yazılır;
gönderim hata verse de hesap kalır ve ekran açılır.

| Kural | Neden |
| --- | --- |
| Adres yalnızca e-postası doğrulanmamış, kendi kaydıyla açılmış (şifresi olan) etkin hesapta değişir | Doğrulanmış adres bu yoldan değiştirilemez; davetle açılan hesap şifresini davet bağlantısında belirler, bu yol ona kapalıdır. |
| Kayıt oturumundan (`Session.viaRegistration`) şifresiz, girişle açılmış oturumdan doğru şifreyle | Kaydı yapan kişi formu yeniden doldurmaz; açık kalmış başka bir oturumla adres ele geçirilemez. |
| Eski doğrulama ve şifre sıfırlama bağlantıları geçersiz olur, diğer oturumlar kapanır | Eski adrese giden bağlantıyla hesap doğrulanamaz ya da şifresi değiştirilemez. |
| Yeni adres doğrulanana kadar hesap doğrulanmış sayılmaz | Başvuru ve rol onayı yine e-posta doğrulaması ister. |
| Kişi başına saatte 5, IP başına saatte 20 deneme; yanlış şifre de sayılır | Şifre tahmini ve toplu deneme sınırlanır. |
| Çakışmada tek genel mesaj | Hangi adresin ya da numaranın başka bir hesapta olduğu açık edilmez. |
| Denetim kaydı `account.verification_email_changed`: yalnızca alan adları | Adresler kişisel veridir. |

Öğrencide ilk okul adresi ve öğrenci numarası "doğrulanmadı" olarak saklanır ve öğrencilik organizatörün transkript
incelemesiyle onaylanır ([applications.md](applications.md#doğrulama-mailine-ulaşamayan-kişi-kişisel-e-postayla-devam)).
Kod: `src/modules/accounts/verify-email-change.ts`, kurallar `personal-email-rules.ts`, ekran `src/app/eposta-bekleniyor/`.

## Role göre ekranlar

Giriş yapan kişinin ne göreceğini tek bir sunucu fonksiyonu hesaplar: `getRoleView()` / `roleViewFor()`
(`src/modules/accounts/role-view.ts`; kurallar `role-view-rules.ts`, birim testli). Panel, profil, üst menü,
telefon menüsü, ana sayfadaki oda, etkinlik sayfası ve başvuru sayfası bunu kullanır. Birden fazla rolü olan kişi
bütün rollerinin bölümlerini görür; panelin adı en önemli rolden gelir (yönetici › organizatör › eğitmen › jüri).

**Bu yalnızca görünümdür.** Gizlenen bir bağlantı ya da alan yetki vermez veya almaz; sunucudaki yetki
kontrolleri (`authorize`, `can`, `requireEventPermission`) aynen çalışır.

- **Öğrenci:** katılımcı ya da başvuru sahibi rolü olan, ya da hiçbir görevi ve rol isteği olmayan hesap.
  "Oyuncu Paneli" adı, öğrenci numarası alanı, menüdeki "Oyuna Katıl" / "Oyununu Teslim Et" ve etkinlik
  sayfasındaki "Başvur" düğmesi yalnızca ziyaretçi ve öğrencide görünür.
- **Hem katılımcı hem görevli** olan kişi yarışmacıdır: menüde öğrencinin işi kalır, panelde iki rolün bölümleri görünür.
- **Görevlide** menünün ilk kaseti ve odadaki masa aynı yerde rolün ana işine gider; kaset tasarımı aynıdır.

| Kim | Panelin adı | Paneldeki kartlar (en üstte) | Menüde ve odada ilk iş | Profil |
| --- | --- | --- | --- | --- |
| Ziyaretçi | — (giriş sayfası) | — | Oyuna Katıl / Oyununu Teslim Et | — |
| Sistem yöneticisi | Yönetim Paneli | Etkinlik yönetimi, Kullanıcılar, Bekleyen istekler (sayı), Fakülteler | Yönetim | Öğrenci no yok; "organizatöre başvurun" notu yok |
| Organizatör | Organizatör Paneli | Etkinliklerim (yönettiği etkinlikler) | Yönetim | Öğrenci no yok |
| Eğitmen | Eğitmen Paneli | Eğitimlerim, Destek talepleri, Hakedişlerim (etkinlik başına) | Eğitimlerim | Öğrenci no yok |
| Yardımcı eğitmen | Yardımcı Eğitmen Paneli | Eğitmenle aynı | Eğitimlerim | Öğrenci no yok |
| Jüri | Jüri Paneli | Değerlendirilecek oyunlar (atanan sayı) | Değerlendirme | Öğrenci no yok |
| Katılımcı | Oyuncu Paneli | Takımım, Program, Devam durumum, Oyun teslimi | Oyuna Katıl / Oyununu Teslim Et | Öğrenci no var |
| Başvuru sahibi | Oyuncu Paneli | Başvurumun durumu | Oyuna Katıl / Oyununu Teslim Et | Öğrenci no var |
| Onay bekleyen (ekip kaydı) | Ekip Paneli | Rol isteğim (durumu; doğrulama gerekiyorsa uyarı) | Rol İsteğim | Öğrenci no yok |

Görevli başvuru sayfasını açarsa formu değil, panelinin yerini görür; başvuru kuralı (öğrenci e-postası) sunucuda
aynen denetlenir. E-posta doğrulama mesajı da role göredir: öğrenciye "başvurabilirsiniz", onay bekleyene "isteğiniz
artık onaylanabilir" der. Sekme başlığı role göre değişmesin diye `/panel` sekmesi yalnızca "Panel" der.

## Profil ve hesap durumu

- **Profilim** (`/panel/profil`): kullanıcı ad soyad ve telefonunu, öğrenciyse öğrenci numarasını düzenler. Telefon
  boşluk ve tirelerden arındırılıp 10–15 rakam olarak saklanır; öğrenci numarası benzersizdir. Öğrenci numarası
  alanı yalnızca öğrenciye gösterilir; öğrenci olmayanın formundan elle gönderilen değer sunucuda yok sayılır ve
  kayıtlı değer silinmez. E-posta burada değişmez (doğrulama gerektirdiği için organizatör aracılığıyla; sistem
  yöneticisine bu not gösterilmez). Her değişiklik işlem kaydına yazılır.
- **Kullanıcılar** (`/yonetim/kullanicilar`, yalnızca sistem yöneticisi, `system.users.manage`): ad, e-posta
  ya da öğrenci numarasıyla arama, aktif/pasif filtresi ve sayfa başına 20 kayıtla sunucu tarafında sayfalama.
- **Pasifleştirme:** hesap giriş yapamaz, açık oturumları hemen kapanır, şifre sıfırlama e-postası almaz.
  Başvuru, oyun, puan ve sertifika gibi veriler silinmez; hesap yeniden etkinleştirilebilir.
  Kurallar (`modules/accounts/profile-rules.ts`): yönetici kendi hesabını pasifleştiremez ve sistemdeki son
  aktif yönetici pasifleştirilemez. İki yöneticinin aynı anda birbirini kapatmaması için işlem, aktif
  yönetici satırlarını kilitleyerek (`SELECT … FOR UPDATE`) yapılır.
