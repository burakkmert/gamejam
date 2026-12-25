# Veri saklama ve silme politikası

Kişisel veri yalnızca gerektiği sürece tutulur. Süresi dolan veri, zamanlanmış iş (`POST /api/cron/jobs`)
her çalıştığında `purgeExpiredData()` ile silinir (`src/modules/retention`). Süreler tek yerde tanımlıdır
(`src/modules/retention/rules.ts`) ve birim testleriyle sabitlenmiştir.

## Süreler

| Veri | Saklama süresi | Süre dolunca |
| --- | --- | --- |
| Transkript dosyası | Etkinliğin son aşaması bittikten sonra 180 gün | Dosya depodan kalıcı silinir. Kayıtta yalnızca adı, boyutu ve özeti kalır (denetim için). |
| Başvurudaki telefon | Aynı | Boşaltılır |
| Değerlendiricinin özel notu | Aynı | Boşaltılır (puanlar kalır) |
| Gönderilmiş ya da kalıcı olarak başarısız e-postalar (alıcı ve içerik) | 30 gün | Silinir. Bekleyen e-posta yaşından bağımsız olarak kalır. |
| Kullanılmış ya da süresi dolmuş doğrulama ve sıfırlama bağlantıları | 30 gün | Silinir |
| Süresi dolmuş oturumlar | Süre dolunca | Silinir |
| Okunmuş bildirimler | 1 yıl | Silinir |
| Kullanıcının sildiği dosya (galeri fotoğrafı vb.) | 7 gün (yanlışlıkla silmeye karşı pay) | Depodan kalıcı silinir. Silindiği andan itibaren kimse erişemez. |
| Hız sınırı sayaçları | Pencere dolunca | Silinir |

## Saklanmaya devam edenler ve gerekçesi

| Veri | Neden |
| --- | --- |
| Ad, öğrenci numarası (kişisel e-postayla devam eden öğrencinin beyan ettiği okul adresi ve numara dahil), bölüm, başvuru durumu | Önceki yıllarda reddedilen öğrencinin yeni başvuruda tanınması bir iş kuralıdır (KT-03). Geçmiş etkinliklerin katılımcı listesi ve istatistikleri de bunlara dayanır. |
| Sertifikalar | Belge, QR doğrulama sayfasından yıllar sonra da doğrulanabilmelidir. |
| Jüri puanları, sonuçlar, oyunlar | Arşivin bütünlüğü; değiştirilemez kayıtlardır. |
| Hakedişler ve düzeltmeleri | Mali kayıt; muhasebe denetimi için değiştirilemez. |
| Denetim kaydı | Kimin neyi değiştirdiğinin kanıtı. Kişisel veri değil, kayıt kimliği ve değişen alanlar tutulur. |

## Diğer kurallar

- **Genel arşiv** yalnızca belirli alanları gösterir: etkinlik, oyun, takım adı, ödüller, izin verilmiş
  galeri. Öğrenci numarası, telefon, not ortalaması, transkript ve ücret hiçbir zaman genel sayfada yer almaz.
- **Medya görünürlüğü:** gönderiyi yükleyen kişi "herkese açık" ya da "yalnızca etkinlik üyeleri"
  seçeneğini seçer; organizatör gönderiyi gizleyebilir. Her istekte bu seçim denetlenir.
- **Hesap kapatma:** yönetici hesabı pasifleştirdiğinde bütün oturumlar hemen kapanır. Kişisel verisi
  yukarıdaki sürelere göre silinir. Kendi kendine hesap silme yoktur ([known-limitations.md](known-limitations.md)).
- **Günlükler:** parola, token, oturum değeri ve transkript içeriği günlüğe yazılmaz. Hata mesajı
  kullanıcıya ayrıntı vermez.
- **Geliştirme ve test:** yalnızca sentetik veri kullanılır (`prisma/seed.ts`, test fixture'ları).
- **Yedekler** kişisel veri içerir ve 30 gün tutulur ([backup.md](backup.md)). Silinen veri en geç
  30 gün sonra yedeklerden de çıkar.

## Doğrulama

`tests/integration/retention.test.ts` gerçek veritabanında şunları sınar:
- 180 günü geçen etkinliğin transkripti depodan silinir; telefon ve özel not boşalır; öğrenci numarası ve karar kalır;
- yeni biten etkinliğe dokunulmaz;
- iş ikinci kez çalıştırılınca bir şey yapmaz;
- depo erişilemezse kayıt işaretlenmez, sonraki çalıştırmada tamamlanır;
- eski e-posta ve bağlantılar silinir, bekleyen e-posta kalır.

Her çalıştırma `retention.purged` olarak denetim kaydına yazılır.
