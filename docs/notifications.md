# Duyuru ve bildirim (madde 14)

## Duyuru

- Organizatör **Duyurular** sekmesinden duyuru yazar.
- Hedef roller seçilebilir (ör. yalnızca jüri); hiçbir rol seçilmezse etkinlikteki herkese gider.
- Yayın zamanı boşsa duyuru hemen yayınlanır. İleri bir tarih verilirse zamanlanmış iş o zamanda yayınlar. Yayınlanmamış duyuru iptal edilebilir.
- Yayınlama koşullu güncellemeyle yapılır; iki iş aynı anda çalışsa da duyuru bir kez gider.
- Yayınlanan duyuru her alıcıya uygulama içi bildirim olarak düşer. "E-posta da gönder" seçildiyse ayrıca e-posta kuyruğa eklenir.

## Uygulama içi bildirim

- Üst menüde **Bildirimler** bağlantısı okunmamış bildirim sayısını gösterir.
- `/bildirimler` sayfasında bildirimler tek tek ya da topluca okundu yapılır.
- Kişi yalnızca kendi bildirimini değiştirebilir: sorgu her zaman `userId` ile filtrelenir.

## E-posta şablonları

- Duyuru, hatırlatma ve belge e-postalarının konusu ve metni panelden düzenlenir. Etkinliğe özel şablon yoksa varsayılan metin kullanılır.
- Kullanılabilir değişkenler:

  | Değişken | Anlamı |
  | --- | --- |
  | `{{ad}}` | alıcının adı |
  | `{{etkinlik}}` | etkinlik adı |
  | `{{baslik}}` | duyuru ya da hatırlatma başlığı |
  | `{{mesaj}}` | duyuru metni |
  | `{{baglanti}}` | ilgili sayfanın bağlantısı |
  | `{{tarih}}` | ilgili tarih |
  | `{{belge_no}}` | belge numarası |

- **Güvenlik** (`src/modules/notify/template.ts`, birim testli):
  - Listede olmayan değişken içeren şablon kaydedilmez.
  - Şablon düz metindir. E-postanın HTML sürümü gönderimde bu metinden üretilir ve her şey kaçışlanır (`src/lib/mail/compose.ts`); kullanıcı adına ya da şablona yazılan `<script>` e-postada metin olarak görünür.
  - Gönderimde konuya "Game Jam Platformu" eklenir (yoksa); metnin sonuna kimin, hangi siteden ve neden gönderdiği yazılır.
  - Konu satırındaki satır sonları silinir (başlık enjeksiyonu).
  - `{{constructor}}` gibi nesne özellikleri değişken sayılmaz.

## Zamanlanmış hatırlatmalar

Zamanlanmış iş (`/api/cron/jobs`, yerelde `npm run jobs:run`) bildirim ve e-posta gönderir:

| Hatırlatma | Kime | Ne zaman |
| --- | --- | --- |
| Başvurunun son günü | Henüz başvurmamış öğrenci hesapları | Son 24 saat |
| Kabul onayının son tarihi | Kabul edilip onaylamamış aday | Son 24 saat |
| Yaklaşan eğitim | Katılımcılar ve oturumun eğitmenleri | Başlamadan 24 saat önce |
| Teslim son tarihi | Oyununu kesinleştirmemiş takımların üyeleri | Son 24 saat |
| Eksik jüri değerlendirmesi | Onaylamamış jüri üyeleri | Teslim süresi dolduktan sonra, günde bir |

Her hatırlatma `ReminderLog` tablosuna benzersiz bir anahtarla yazılır; aynı kişiye iki kez gitmez.
