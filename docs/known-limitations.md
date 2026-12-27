# Bilinen sınırlılıklar

Bilinçli olarak dışarıda bırakılan ya da kurulumu yapan kişiye bırakılan konular.

## Güvenlik

- **İki aşamalı doğrulama (2FA) yok.** Parola Argon2id ile özetlenir ve deneme sınırı vardır, ama
  yönetici ve organizatör hesapları için TOTP eklenmesi önerilir.
- **Genel istek sınırı bellekte tutulur.** Tek sunucuda doğru çalışır; birden çok kopyada toplam sınır kopya
  sayısıyla çarpılır. Canlıdaki (Vercel) durumu aşağıda "Barındırma" başlığında.
- **IP adresi barındırmanın başlığından okunur.** Vercel'de `X-Vercel-Forwarded-For`, başka yerde en sağdaki
  `X-Forwarded-For` değeri alınır. Birden çok vekil zincirinde vekil sunucu başlığı kendisi yazmalıdır.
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

Canlı kurulum **Vercel (Hobby, `fra1`) + Supabase** (PostgreSQL, Storage, pg_cron) üzerindedir
([deployment.md](deployment.md)). Bu kurulumun sınırları:

- **Virüs taraması yok (kapalı).** ClamAV sürekli çalışan bir süreç ve en az 2 GB bellek ister; Vercel
  fonksiyonlarında çalışmaz. `CLAMAV_HOST` boştur. İçerik imzası, boyut, tür, kota ve zip denetimleri yine
  yapılır; tarayıcıdan doğrudan yüklenen dosya bu denetimlerden geçmeden kullanılmaz. Yerelde `docker compose`
  ClamAV'ı çalıştırır; KT-19 clamd protokolünü konuşan sahte bir tarayıcıyla (EICAR test imzası) denenir.
- **Genel istek sınırı fonksiyon kopyası başına bellektedir.** Vercel aynı anda birden çok fonksiyon kopyası
  çalıştırabildiği için bu sınır (dakikada 60 yazma, 240 sayfa) canlıda kopya sayısıyla çarpılır ve kopya
  yeniden başlayınca sıfırlanır. Giriş, şifre sıfırlama, kayıt, oylama, yükleme ve yorum sınırları
  veritabanında tutulur; bunlar kopyalar arasında ortaktır ve etkilenmez. Paylaşılan sayaç (Redis vb.) eklenmedi.
- **İstek gövdesi 4,5 MB ile sınırlı.** Büyük dosyalar bu yüzden tarayıcıdan depoya doğrudan yüklenir.
  JavaScript kapalıyken form dosyayı sunucuya gönderir; 4,5 MB'ı aşan dosya o durumda yüklenemez.
- **Zamanlanmış işler dakikada birdir.** Supabase pg_cron `/api/cron/jobs` ucunu dakikada bir çağırır.
  E-postalar normalde cevaptan hemen sonra (`after()`) gider; davet süresi, hatırlatma, PDF ve saklama işleri
  en geç bir dakika gecikebilir. Zamanlayıcı durursa iş ve e-postalar kuyrukta bekler, kaybolmaz.
- **Supabase ücretsiz planı** bir hafta istek almayan projeyi duraklatır; sunumdan önce panelden açılması
  gerekebilir. Bağlantı sınırı küçük olduğu için havuz Vercel'de 3 bağlantıdır (`DB_POOL_MAX`). Otomatik yedekler
  plana bağlıdır; uygulamanın kendi yedeği ([backup.md](backup.md)) canlı için de alınmalıdır.
- **Demo adreslerine canlıda e-posta gitmez.** `APP_URL` https ise `gamejam.local` ve alt alan adlarına
  SMTP'den gönderilmez; e-postalar ekranında "Demo adresi, gönderilmedi." görünür ve yeniden denenmez.
- **Gmail SMTP ile gönderim.** Canlıda e-posta bir Gmail hesabından uygulama şifresiyle gider. Gönderen alan
  adı Gmail olduğu için SPF/DKIM bizim elimizde değildir; ilk e-postalar spam klasörüne düşebilir (ekranlarda
  bu yazılır). Günlük gönderim sınırı Gmail'indir.
- **HTML5 oyunlar ikinci bir adres gerektirir.** Canlıda `gamejam-oyun.vercel.app` aynı yayının ikinci adıdır.
  Verilmezse oyunlar güvenlik için hiç oynatılmaz; bağlantı ve indirme seçenekleri çalışır.
- **Alan adları Vercel'in alt alan adlarıdır** (`*.vercel.app`). Kuruma ait alan adı bağlanmadı.

**Diğer kurulumlar.** Depoda Docker kapsayıcısıyla Google Cloud Run (`cloudbuild.yaml`,
`scripts/gcp-yayin.sh`) ve Render (`render.yaml`) tarifleri de var; canlıda kullanılmıyorlar. Cloud Run
cevaptan sonra işlemci vermediği için orada `BACKGROUND_JOBS=cron` gerekir (e-postalar da zamanlanmış işte
gider) ve bellek içi sınırın doğru kalması için tek kopya (`--max-instances 1`) kullanılır.

## Performans ölçümü

- Yük testi sonuçları ([test-report.md](test-report.md)) geliştirme bilgisayarında, uygulama ve veritabanı
  aynı makinedeyken ölçüldü. Canlıda süreler Vercel fonksiyonunun soğuk başlangıcına ve Supabase bağlantısına
  göre değişir; `PERF_BASE_URL` ile canlı adrese karşı tekrarlanabilir (canlı veriyi değiştirmez, yalnızca
  sayfa okur). Canlıya karşı yük testi bu raporda çalıştırılmadı.
