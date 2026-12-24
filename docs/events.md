# Etkinlik yönetimi, takvim ve tema

## Sayfalar

| Adres | Kim görür | İçerik |
| --- | --- | --- |
| `/` | Herkes | Yayındaki ve arşivdeki etkinliklerin listesi |
| `/etkinlik/[slug]` | Herkes (taslak etkinlik hariç) | Etkinliğin temalı ana sayfası |
| `/etkinlik/[slug]?onizleme=1` | Tema düzenleme yetkisi olanlar | Yayınlanmamış taslak temanın ve taslak etkinliğin ön izlemesi |
| `/yonetim/etkinlikler` | Organizatörler, sistem yöneticisi | Yönetilen etkinlikler |
| `/yonetim/etkinlikler/yeni` | Sistem yöneticisi | Yeni etkinlik ya da önceki etkinlikten kopya |
| `/yonetim/etkinlikler/[slug]/…` | Organizatörler, sistem yöneticisi | Genel, Ayarlar, Takvim, Roller, Tema, Sponsor ve SSS |

## Etkinlik durumu

```mermaid
stateDiagram-v2
    [*] --> Taslak
    Taslak --> Yayında: Yayınla (ayarlar, 4 aşama ve tema hazırsa)
    Yayında --> Taslak: Yayından kaldır
    Yayında --> Arşiv: Arşivle
    Arşiv --> Yayında: Arşivden çıkar (yalnızca sistem yöneticisi)
```

- Taslak etkinlik ziyaretçiye hiç gösterilmez (404).
- Arşivlenen etkinlikte yalnızca okuma izinleri çalışır; ayarlar, takvim, tema ve roller değiştirilemez. Etkinlik son yayınlanan temasıyla sabit kalır.
- Durum değişikliği koşullu güncellemeyle yapılır (`WHERE status = eski durum`); iki kişi aynı anda değiştirmeye çalışırsa yalnızca biri başarılı olur.

## Önceki etkinlikten kopyalama

| Kopyalanır | Kopyalanmaz |
| --- | --- |
| Ayarlar (kontenjan, öncelik kuralları, takım kuralları, devam eşiği, yoklama süreleri, puan ağırlıkları) | Başvurular |
| Takvim; tarihler yıl farkı kadar kaydırılır | Kullanıcılar ve rol atamaları |
| Aktif tema (yeni etkinlikte sürüm 1 olur) | Puanlar, teslimler, jüri değerlendirmeleri |
| Sponsorlar ve SSS | İşlem kayıtları |

"Kişisel e-postayla başvuruya izin ver" ayarı kopyalanmaz; yeni etkinlikte kapalı başlar ve bilerek açılır.

Başvuru formuna eklenen özel alanlar da kopyalanır. Jüri kriterleri ve ücret tarifeleri kopyalanmaz; her etkinlikte yeniden girilir.

## Takvim ve `isPhaseOpen`

Dört aşama vardır: Başvuru, Eğitim, Yarışma, Sonuçlar. Kurallar:

- Her aşamanın bitişi başlangıcından önce olamaz.
- Bir aşama, öncekinin bitişinden önce başlayamaz.
- Saatler Türkiye saatiyle girilir ve gösterilir.

Başvuru, teslim, oylama gibi işlemler `isPhaseOpen(eventId, "APPLICATION")` kontrolünden geçer (`src/modules/events/queries.ts`). Kural saf fonksiyon olarak `src/modules/events/phases.ts` içindedir ve birim testlidir.

## Dinamik ayarlar (madde 20)

Kontenjan, puan, eşik ve yoklama süresi gibi iş kuralı sayıları kodda sabit değildir; `EventSettings` tablosundan okunur ve **Ayarlar** sekmesinden değiştirilir. Yoklamanın ne zaman açılıp kapanacağı ve kaç dakika sonra "geç" sayılacağı da buradadır. Öğrenci e-posta alan adının yanında "Kişisel e-postayla başvuruya izin ver" seçeneği de buradadır (varsayılan kapalı; bkz. [applications.md](applications.md#okul-e-postasına-ulaşamayan-öğrenci-kişisel-e-postayla-kayıt)). Kaydederken tutarlılık kontrol edilir: örneğin 8 takım × 2 programcı = 16 programcı gerekirken kontenjan 15 ise kayıt reddedilir.

## Görsel tema

- Tema alanları: ana renk, ikincil renk, başlık yazı tipi, ana sayfa düzeni (blokların sırası ve görünürlüğü).
- Tema CSS değişkenleri olarak uygulanır: `--primary`, `--secondary`, `--on-primary`, `--on-secondary`, `--font-heading`. Sayfa bileşenleri renkleri doğrudan değil, bu değişkenlerden alır.
- **Sürümlüdür:** her kayıt yeni bir `EventTheme` satırı oluşturur, eski sürümler silinmez. Etkinliğin `activeThemeId` alanı yayındaki sürümü gösterir. Herhangi bir eski sürüm tekrar yayına alınabilir.
- **Taslak ve ön izleme:** "Taslak olarak kaydet" ziyaretçiye görünmez. Taslak, yalnızca tema düzenleme yetkisi olanların açabildiği `?onizleme=1` bağlantısında gösterilir.
- **Kontrast kontrolü:** renk seçilirken WCAG kontrast oranı hesaplanır. Ana renk üzerindeki beyaz yazının ve ikincil renk üzerindeki koyu yazının oranı 4.5:1'in altındaysa uyarı gösterilir.
- Ana sayfa blokları: giriş, geri sayım, etkinlik hakkında ve kurallar, takvim, organizatörler, eğitmenler, sponsorlar, SSS. Sıra numarası 0 olan blok ziyaretçiye gösterilmez.
- Logo, kapak ve arka plan görselleri **Tema** sekmesinden yüklenir. Yükleme yeni bir taslak sürüm oluşturur; renk ya da düzen değişince önceki sürümün görselleri aynen taşınır.

## Herkese açık sayfada gizlilik

Etkinlik ana sayfasında organizatör ve eğitmenlerin yalnızca adı gösterilir. E-posta gibi kişisel bilgiler sorguda hiç seçilmez.
