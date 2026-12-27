# API

Uygulama iki tür sunucu ucu kullanır:

- **Route handler'lar** (`route.ts`): dosya indirme, JSON veri, CSV/PDF dışa aktarma, sağlık kontrolü,
  zamanlanmış işler. Adresleri sabittir; aşağıda tek tek listelenmiştir.
- **Sunucu eylemleri** (`actions.ts`): bütün formlar (başvuru, kabul, yoklama, teslim, puanlama…).
  Next.js bunları sayfanın kendi adresine POST olarak gönderir; ayrı bir REST adresi yoktur.

Bütün uçlar `proxy.ts` üzerinden geçer: güvenlik başlıkları eklenir, IP başına hız sınırı uygulanır.

## Ortak kurallar

| Konu | Kural |
| --- | --- |
| Kimlik | `gj_session` çerezi: HttpOnly, Secure (https), SameSite=Lax. Çerezde rastgele bir değer, veritabanında onun SHA-256 özeti tutulur. |
| Yetki | Her istekte sunucuda kontrol edilir: rol → izin (`can`) ve kaynak sahipliği. Başkasının kaydı istenirse **404** döner; kaydın varlığı sızmaz. |
| Doğrulama | Girdi Zod şemasıyla doğrulanır; geçersiz alanlar alan adıyla döner. |
| CSRF | Sunucu eylemleri yalnızca aynı kökenden gelen POST isteklerini kabul eder (Next.js köken denetimi). Çerez SameSite=Lax. Veri değiştiren iki route handler var: gizli anahtarla korunan `POST /api/cron/jobs` ve `POST /api/yukleme`; ikincisi `Origin` başlığını `APP_URL` ile karşılaştırır, başka kökenden gelen isteğe 403 döner. |
| Hız sınırı | IP başına dakikada sayfa 240, API 300, yazma (POST) 60 istek. Aşılırsa **429** ve `Retry-After`. Giriş ve şifre sıfırlama ayrıca e-posta ve IP başına sınırlıdır. |
| Önbellek | Kişiye özel yanıtlar `Cache-Control: private, no-store`. |

### Hata biçimi

```json
{ "error": { "code": "NOT_FOUND", "message": "Kayıt bulunamadı.", "fieldErrors": { "email": ["..."] } } }
```

| HTTP | `code` | Ne zaman |
| --- | --- | --- |
| 400 | `VALIDATION` | Geçersiz girdi (`fieldErrors` alan alan mesaj içerir) |
| 401 | `UNAUTHORIZED` | Giriş yapılmamış ya da oturum geçersiz |
| 403 | `FORBIDDEN` | Rol yetmiyor, kaynak yine de görünür (ör. arşivlenmiş etkinlikte yazma) |
| 404 | `NOT_FOUND` | Kayıt yok ya da kişinin görmeye yetkisi yok |
| 409 | `CONFLICT` | İş kuralı çakışması (kontenjan doldu, süre bitti, kayıt kesinleşti) |
| 429 | `RATE_LIMITED` | Hız sınırı aşıldı |
| 500 | `INTERNAL` | Beklenmeyen hata. Ayrıntı yalnızca sunucu günlüğündedir. |

Sunucu eylemlerinde aynı hatalar form üzerinde Türkçe mesaj olarak gösterilir (`errorToFormState`).

## HTTP uçları

| Yöntem ve adres | Kim | Ne döner |
| --- | --- | --- |
| `GET /api/health` | Herkes | `{ status, database, latencyMs }`. Veritabanına ulaşılamazsa 503. Barındırma servisinin sağlık kontrolü içindir. |
| `POST /api/cron/jobs` | `Authorization: Bearer <CRON_SECRET>` | Zamanlanmış işleri çalıştırır: e-posta kuyruğu, süresi dolan davetler, tema bildirimi, duyurular, hatırlatmalar, sertifika PDF'leri, küçük görseller, hız sınırı temizliği, veri saklama. Her işin sonucunu JSON olarak döner. `CRON_SECRET` yoksa 503. |
| `POST /api/yukleme?islem=…&a=…` | Formun kendi izni | Dosya yüklenen formların ilerleme çubuğu için: tarayıcı formu buraya gönderir, uç aynı formun sunucu eylemini çağırır (oturum, izin, kota, dosya denetimi ve hız sınırı aynı). `Origin` aynı kökenden değilse 403, bilinmeyen işlem 400, oturum yoksa 401. Yanıt formun sonucudur (JSON). İşlem listesi: `src/lib/upload-progress.ts`. Dosyalar bu isteğin gövdesinde gelmez: önce `POST /api/yukleme/hazirla` ile depoya doğrudan yüklenir, formda yalnızca yükleme kimliği (`__yukleme:<alan>`) gelir; sunucu geçici dosyayı okuyup formun işlemine verir, sonra siler. |
| `POST /api/yukleme/hazirla?islem=…&a=…` | Oturum; başvuru dışında etkinlikte rol | Gövde `{field, name, size, type}`. Alan, beyan edilen boyut, saatlik sınır (60), bekleyen yükleme sayısı (20) ve kota denetlenir; 15 dakikalık geçici kayıt açılır ve kısa süreli imzalı PUT adresi döner (`{id, url, headers}`). `Origin` aynı kökenden değilse 403, oturum yoksa 401, kural ihlalinde 400. |
| `GET /api/dosyalar/{id}` | Dosyanın yetkilisi | 5 dakikalık imzalı depo bağlantısına 302 yönlendirme. Transkript: yükleyen kişi, o etkinliğin organizatörü, sistem yöneticisi (KT-06). Eğitim materyali: etkinlik üyeleri. Genel dosya: herkes. |
| `GET /api/galeri/{postId}/{variant}` | Gönderiyi görebilen | `original` ya da `thumb`. Görünürlük (herkese açık ya da etkinlik üyeleri) her istekte denetlenir. |
| `GET /api/etkinlik/{slug}/duvar` | Etkinlik sayfasını görebilen | Canlı paylaşım duvarı: `{ posts: [...] }`, en yeniler. |
| `GET /api/etkinlik/{slug}/tema` | Etkinlik üyesi | `{ theme, serverTime }`. Açıklanma saatinden önce başlık ve açıklama yalnızca temayı yöneten organizatöre döner (KT-11). |
| `GET /api/etkinlik/{slug}/hakedisler/{id}` | Hakedişin sahibi, organizatör | `{ payout }`. Eğitmen başkasının hakedişini isterse 404 (KT-18). |
| `GET /etkinlik/{slug}/program/takvim.ics` | Programı görebilen | Eğitim programı (iCalendar): Google, Apple ve Outlook takvimine eklenir. |
| `GET /oyun-dosyasi/{token}/{...path}` | Yalnızca `GAMES_ORIGIN` adresinden | HTML5 oyun dosyası. Süreli ve imzalı token ister, çerez kullanmaz, kendi kum havuzu CSP'si vardır. Uygulamanın adresinden istenirse 404 (KT-23). |
| `GET /yonetim/etkinlikler/{slug}/basvurular/disa-aktar` | `applications.view` | Başvurular ve puanlar (CSV) |
| `GET /yonetim/etkinlikler/{slug}/hakedis/disa-aktar` | `reports.view` | Hakedişler (CSV) |
| `GET /yonetim/etkinlikler/{slug}/butce/disa-aktar`, `…/butce/pdf` | `reports.view` | Maliyet raporu (CSV, PDF) |
| `GET /yonetim/etkinlikler/{slug}/istatistik/disa-aktar`, `…/istatistik/pdf` | `reports.view` | İstatistikler ve tekrar başvuru raporu (CSV, PDF) |

CSV dosyaları Excel'de Türkçe karakterlerle açılır: UTF-8 ve BOM. Hücre başındaki `=`, `+`, `-`, `@`
kaçışlanır, böylece formül enjeksiyonu yapılamaz.

## Sunucu eylemleri

Her eylem aynı kalıbı izler:
1. Oturum ve etkinlik izni kontrol edilir: `run(eventId, "izin", iş)`.
2. Form verisi şemayla doğrulanır: `parseForm`.
3. Modül servisi çağrılır. Servis gerekiyorsa transaction ve satır kilidi kullanır, denetim kaydını aynı transaction içinde yazar.
4. Hata, form üzerinde gösterilecek mesaja çevrilir.

Eylem dosyaları sayfalarının yanındadır (`src/app/**/actions.ts`):

| Alan | Dosyalar | Örnek eylemler |
| --- | --- | --- |
| Hesap | `kayit`, `giris`, `eposta-dogrula`, `sifremi-unuttum`, `sifre-sifirla`, `sifre-degistir`, `davet`, `panel/profil` | kayıt, giriş, çıkış, şifre sıfırlama, profil güncelleme |
| Başvuru | `etkinlik/[slug]/basvuru`, `yonetim/…/basvuru-formu`, `yonetim/…/basvurular` | başvuru gönderme, form alanları, puanlama, otomatik seçim, elle karar, davet |
| Eğitim | `etkinlik/[slug]/program`, `yoklama`, `yonetim/…/egitimler`, `yonetim/…/hakedis` | QR üretme, yoklama, soru ve puan, hakediş onayı ve düzeltmesi |
| Takım ve jam | `etkinlik/[slug]/takim/…`, `yonetim/…/takimlar`, `yonetim/…/calisma-alanlari`, `yonetim/…/jam`, `etkinlik/[slug]/yaratici`, `etkinlik/[slug]/destek` | takım üretme, üye değiştirme, tema, yaratıcı girdi, destek talebi |
| Oyun | `etkinlik/[slug]/takim/[teamId]/oyun`, `yonetim/…/teslimler`, `oyunlar/[slug]` | oyun bilgisi, sürüm yükleme, kesinleştirme, yayınlama, halk oyu |
| Jüri | `etkinlik/[slug]/juri/[gameId]`, `yonetim/…/juri` | kriterler, atama, puan gönderme, ödüller |
| Sosyal | `etkinlik/[slug]/galeri`, `yonetim/…/galeri`, `yonetim/…/duyurular`, `bildirimler` | gönderi, beğeni, yorum, şikâyet, moderasyon, duyuru |
| Belge ve bütçe | `yonetim/…/belgeler`, `yonetim/…/butce` | sertifika şablonu, düzenleme ve iptal; bütçe, envanter, ikram, görevler |
| Yönetim | `yonetim/etkinlikler/[slug]`, `yonetim/etkinlikler/yeni`, `yonetim/fakulteler`, `yonetim/kullanicilar` | etkinlik ayarları, aşamalar, roller, tema sürümü, arşivleme; kullanıcı pasifleştirme |

Hangi eylemi hangi rolün çalıştırabildiği: [permission-matrix.md](permission-matrix.md).
