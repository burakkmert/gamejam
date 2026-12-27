# Bilinen sınırlılıklar

Bilinçli olarak dışarıda bırakılan ya da kurulumu yapan kişiye bırakılan konular.

## Güvenlik

- **İki aşamalı doğrulama (2FA) yok.** Parola Argon2id ile özetlenir ve deneme sınırı vardır, ama
  yönetici ve organizatör hesapları için TOTP eklenmesi önerilir.
- **Genel istek sınırı bellekte tutulur.** Tek sunucuda doğru çalışır. Birden çok kopya çalıştırılırsa
  toplam sınır kopya sayısıyla çarpılır. Giriş, şifre sıfırlama ve oy sınırları veritabanında tutulduğu
  için bundan etkilenmez. Çok kopyalı kurulumda paylaşılan bir sayaç (Redis vb.) gerekir.
- **IP adresi tek vekil varsayımıyla okunur.** En sağdaki `X-Forwarded-For` değeri alınır. Birden çok
  vekil zincirinde vekil sunucu başlığı kendisi yazmalıdır.
- **CSP'de `'unsafe-inline'` betik izni var.** Sebebi Next.js'in satır içi başlatma betikleri. Dış betik
  yasak ve kullanıcı içeriği betik olarak basılmadığı için risk düşüktür. Nonce, sayfaların önceden
  çizilmesini kapatacağı için kullanılmadı.
- **Virüs taraması isteğe bağlıdır.** `CLAMAV_HOST` verilmezse tarama atlanır; içerik imzası, boyut,
  uzantı ve zip denetimleri yine yapılır. Canlıda ClamAV kapsayıcısı çalıştırılması önerilir.
- **Geniş çaplı DDoS** uygulama katmanında engellenemez; barındırma servisinin korumasına dayanılır.

## İşlev

- **Kendi kendine hesap silme yok.** Silme talebini yönetici karşılar: hesabı pasifleştirir, oturumlar
  hemen kapanır, kişisel veri saklama sürelerine göre silinir. Ad ve öğrenci numarası "önceki ret"
  kuralı ve arşiv bütünlüğü için tutulur ([data-retention.md](data-retention.md)).
- **Ödeme yapılmaz.** Hakedişler hesaplanır, onaylanır ve "ödendi" olarak işaretlenir. Para transferi
  kurumun kendi sürecindedir; banka bilgisi tutulmaz.
- **SMS ya da anlık bildirim yok.** Bildirimler uygulama içinde ve e-postayla gider.
- **Tek dil (Türkçe) ve tek saat dilimi (Europe/Istanbul).** Tarih ve saatler sunucuda bu dilime göre
  yorumlanır.
- **GitHub puanı herkese açık veriye dayanır.** Özel depolar görülmez. API sınırı aşılırsa puan
  "bekliyor" kalır ve organizatör elle değerlendirir (KT-21).
- **E-posta teslimi SMTP servisine bağlıdır.** Gönderen alan adının SPF/DKIM kayıtları kurulumu yapana aittir.

## Barındırma

- **Sunucusuz fonksiyon platformları uygun değildir.** İstek gövdesi sınırları (birkaç MB) 25 MB'lık
  materyal ve oyun yüklemesine yetmez. Uygulama bir Docker kapsayıcısı olarak çalışır; önerilen kurulum
  Google Cloud Run + Supabase'tir ([deployment.md](deployment.md)). Cloud Run'ın istek sınırı 32 MB'tır;
  uygulamanın kendi sınırı 30 MB (`next.config.ts`).
- **Cloud Run cevaptan sonra işlemci vermez.** Bu yüzden orada `BACKGROUND_JOBS=cron` kullanılır:
  e-postalar (davet, doğrulama, rol isteği dahil) ve GitHub özetleri hemen değil, zamanlanmış işin bir
  sonraki çalışmasında (en geç yaklaşık bir dakika) gider. Zamanlayıcı durursa e-postalar kuyrukta bekler.
- **Cloud Run'da tek kopya ve soğuk başlangıç.** `--max-instances 1` ile bellek içi istek sınırı doğru
  kalır; `--min-instances 0` ile boşta ücret yoktur ama uzun aradan sonraki ilk istek birkaç saniye
  sürer. Dakikada bir çalışan zamanlayıcı servisi her dakika kısa süre uyandırır.
- **Vercel'de virüs taraması yok (kapalı).** ClamAV sürekli çalışan bir süreç ve en az 2 GB bellek ister;
  Vercel fonksiyonlarında çalışmaz. `CLAMAV_HOST` boştur. İçerik imzası, boyut, tür, kota ve zip denetimleri
  yine yapılır; tarayıcıdan doğrudan yüklenen dosya bu denetimlerden geçmeden kullanılmaz.
- **Vercel'de JavaScript kapalıyken 4,5 MB'tan büyük dosya yüklenemez.** Büyük dosyalar tarayıcıdan depoya
  doğrudan yüklenir; JavaScript yoksa form dosyayı sunucuya gönderir ve Vercel 4,5 MB'ı aşan isteği reddeder.
- **Cloud Run'da virüs taraması yok.** ClamAV en az 2 GB bellek ister ve sürekli çalışmalıdır; önerilen
  kurulumda `CLAMAV_HOST` boştur. İçerik imzası, boyut, uzantı ve zip denetimleri yine yapılır.
- **Supabase ücretsiz planı** bir hafta istek almayan projeyi duraklatır; sunumdan önce panelden
  açılması gerekebilir. Bağlantı sınırı küçük olduğu için `DB_POOL_MAX` 3–5 verilir.
- **Demo adreslerine canlıda e-posta gitmez.** `APP_URL` https ise `gamejam.local` ve alt alan adlarına
  SMTP'den gönderilmez; e-postalar ekranında "Demo adresi, gönderilmedi." görünür ve yeniden denenmez.
- **HTML5 oyunlar ikinci bir alan adı gerektirir.** Verilmezse oyunlar güvenlik için hiç oynatılmaz;
  bağlantı ve indirme seçenekleri çalışır.
- **Arka plan işleri bir zamanlayıcıya bağlıdır.** E-posta, davet süresi, hatırlatma ve PDF işleri
  `/api/cron/jobs` çağrıldıkça ilerler. Cloud Run'da Cloud Scheduler dakikada bir çağırır. Depodaki GitHub
  iş akışı 10 dakikada birdir ve yoğun saatlerde birkaç dakika gecikebilir; `BACKGROUND_JOBS=cron` ile
  birlikte kullanılmamalıdır.

## Performans ölçümü

- Yük testi sonuçları ([test-report.md](test-report.md)) 2 çekirdekli, uygulama ve veritabanının aynı
  makinede çalıştığı bir ortamda ölçüldü. Tek kullanıcıda sayfalar 50–120 ms'de açılır. 10 eş zamanlı
  kullanıcıda gecikme işlemci kuyruğundan gelir (yaklaşık 15–17 istek/sn). Canlı ortamın sonuçları
  makineye göre değişir; `PERF_BASE_URL` ile canlı adrese karşı tekrarlanabilir.
