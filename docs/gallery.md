# Medya ve sosyal paylaşım (madde 15)

## Paylaşım

- Katılımcılar ve eğitmenler etkinliğin galerisinden (`/etkinlik/[slug]/galeri`) paylaşım yapar:
  - fotoğraf (PNG, JPG ya da WEBP, en fazla 5 MB),
  - kısa video (MP4, en fazla 25 MB).
- Her paylaşımda açıklama, albüm ve görünürlük seçilir:
  - **Herkes:** giriş yapmamış ziyaretçi de görür; arşiv sayfası ve canlı duvar dahil.
  - **Yalnızca etkinlik üyeleri.**
- Dosyalar özel kovada durur ve `/api/galeri/[paylaşım]/[kucuk|orijinal]` adresinden sunulur. Bu adres her istekte görünürlüğü kontrol eder; izin varsa 5 dakikalık imzalı bağlantıya yönlendirir, yoksa 404 döner.
- Görünürlük kuralı sorguda da uygulanır; görülmemesi gereken paylaşım veritabanından okunmaz.
- Galeri, albüm ve güne göre filtrelenir.

## Beğeni, yorum, etiket

- Paylaşımı görebilen ve giriş yapmış herkes beğenir ve yorum yapar. Beğeni kişi başına birdir (tekil kısıt). Yorumlar hız sınırına tabidir.
- Etkinlik üyeleri kişi ya da takım etiketleyebilir; etiketlenen kişiye bildirim gider.
- Etiketi kaldırabilenler:
  - etiketlenen kişinin kendisi,
  - etiketi koyan,
  - paylaşımın sahibi,
  - organizatör.

## Moderasyon

1. Kullanıcı uygunsuz içeriği gerekçesiyle bildirir. Aynı kişi aynı paylaşımı bir kez bildirebilir.
2. Bildirim organizatörün **Galeri** sekmesindeki moderasyon kuyruğuna düşer.
3. Organizatör üç karardan birini verir:
   - **Gizle:** paylaşımı yalnızca organizatör ve paylaşan görür.
   - **Sil:** paylaşım silinir, dosya silindi olarak işaretlenir.
   - **Uygun, kalsın.**
4. Gizlenen paylaşım geri getirilebilir. Bütün kararlar denetim kaydına yazılır.

## Görsel optimizasyonu

- Yüklenen her fotoğraf için kuyrukta (`npm run jobs:run` ya da `/api/cron/jobs`) en fazla 640 piksellik bir **WebP** kopya üretilir (`sharp`). Yüklemeden hemen sonra da bir deneme yapılır.
- Yeniden kodlama fotoğraftaki EXIF bilgilerini (ör. GPS konumu) temizler.
- Listelerde küçük kopya gösterilir; görseller `loading="lazy"` ile yüklenir.

## Canlı paylaşım duvarı

`/etkinlik/[slug]/duvar` büyük ekran için tam ekran bir sayfadır:

- Her 5 saniyede bir `/api/etkinlik/[slug]/duvar` adresinden en yeni görünür paylaşımları çeker.
- Gizlenen paylaşımlar duvara düşmez.
- Ziyaretçiye yalnızca herkese açık paylaşımlar gösterilir.

## Arşiv

Arşiv sayfası, etkinliğin herkese açık ve görünür fotoğraflarını gösterir.
