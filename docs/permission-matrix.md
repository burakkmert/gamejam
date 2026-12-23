# Yetki matrisi

> Bu belge `npm run docs:permissions` komutuyla `src/lib/authz/permissions.ts` dosyasından üretilir. Elle düzenlemeyin.

## Roller

| Rol | Kapsam |
| --- | --- |
| Ziyaretçi | Giriş yapmamış kişi. Yalnızca herkese açık sayfaları görür. |
| Sistem yöneticisi | Tüm etkinliklerde tüm izinler ve sistem geneli işlemler. |
| Etkinlik rolleri | Her etkinlik için ayrı atanır. Bir kişinin aynı etkinlikte birden fazla rolü olabilir; izinleri birleşir. |

## Etkinlik izinleri

✓ = izin var. Arşiv sütunu, arşivlenmiş etkinlikte bu iznin kullanılıp kullanılamayacağını gösterir.

| İzin | Açıklama | Organizatör | Eğitmen | Yrd. eğitmen | Jüri | Katılımcı | Başvuru sahibi | Arşivde |
| --- | --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `event.view` | Etkinlik paneline erişme | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `event.admin.view` | Etkinlik yönetim sayfalarını görme (salt okunur) | ✓ |  |  |  |  |  | ✓ |
| `event.edit` | Etkinlik bilgilerini ve ayarlarını (kontenjan, kurallar, tarihler) düzenleme | ✓ |  |  |  |  |  |  |
| `event.theme.edit` | Etkinlik temasını ve ana sayfa düzenini düzenleme | ✓ |  |  |  |  |  |  |
| `event.roles.assign` | Etkinliğe organizatör, eğitmen, jüri ve diğer rolleri atama | ✓ |  |  |  |  |  |  |
| `applications.view` | Tüm başvuruları ve transkriptleri görme | ✓ |  |  |  |  |  | ✓ |
| `applications.review` | Başvuruları puanlama, kabul ve ret | ✓ |  |  |  |  |  |  |
| `trainings.view` | Eğitim programını ve materyallerini görme | ✓ | ✓ | ✓ |  | ✓ |  | ✓ |
| `trainings.manage` | Eğitim planlama, eğitmen atama, program değişikliği | ✓ |  |  |  |  |  |  |
| `trainings.materials.upload` | Eğitim materyali yükleme | ✓ | ✓ | ✓ |  |  |  |  |
| `trainings.questions.ask` | Eğitim hakkında soru sorma |  |  |  |  | ✓ |  |  |
| `trainings.questions.answer` | Eğitim sorularını cevaplama | ✓ | ✓ | ✓ |  |  |  |  |
| `attendance.take` | Yoklama alma | ✓ | ✓ | ✓ |  |  |  |  |
| `payouts.view.own` | Kendi hakedişini görme |  | ✓ | ✓ |  |  |  | ✓ |
| `payouts.manage` | Ücret tarifeleri, süre onayı ve ödeme raporları | ✓ |  |  |  |  |  |  |
| `creative.submit` | Yaratıcı girdi gönderme |  |  |  |  | ✓ |  |  |
| `teams.view` | Takımları görme | ✓ | ✓ | ✓ |  | ✓ |  | ✓ |
| `teams.manage` | Takım oluşturma ve düzenleme | ✓ |  |  |  |  |  |  |
| `jam.manage` | Jam temasını, açıklanma zamanını ve teslim süresini yönetme | ✓ |  |  |  |  |  |  |
| `support.request` | Takım adına destek talebi açma |  |  |  |  | ✓ |  |  |
| `support.handle` | Destek taleplerini üstlenme ve çözme | ✓ | ✓ | ✓ |  |  |  |  |
| `submissions.submit` | Oyun teslimi yapma (yalnızca kendi takımı için) |  |  |  |  | ✓ |  |  |
| `submissions.view` | Tüm oyun teslimlerini görme | ✓ |  |  | ✓ |  |  | ✓ |
| `submissions.publish` | Oyunun yayınlanmasını onaylama | ✓ |  |  |  |  |  |  |
| `jury.manage` | Jüri kriterlerini, ağırlıkları ve atamaları yönetme | ✓ |  |  |  |  |  |  |
| `jury.evaluate` | Oyunlara puan verme (yalnızca kendi puanları) |  |  |  | ✓ |  |  |  |
| `results.view` | Sonuçları görme | ✓ |  |  | ✓ | ✓ |  | ✓ |
| `announcements.manage` | Duyuru oluşturma ve planlama | ✓ |  |  |  |  |  |  |
| `gallery.post` | Galeriye fotoğraf/video paylaşma | ✓ | ✓ | ✓ |  | ✓ |  |  |
| `gallery.moderate` | Galeri içeriklerini kaldırma | ✓ |  |  |  |  |  |  |
| `certificates.manage` | Sertifika şablonları ve üretimi | ✓ |  |  |  |  |  |  |
| `budget.manage` | Bütçe, envanter ve organizatör görevleri | ✓ |  |  |  |  |  |  |
| `reports.view` | Raporları ve istatistikleri görme | ✓ |  |  |  |  |  | ✓ |
| `audit.view` | İşlem kayıtlarını (audit log) görme | ✓ |  |  |  |  |  | ✓ |

## Sistem izinleri

Yalnızca sistem yöneticisinde bulunur.

| İzin | Açıklama |
| --- | --- |
| `system.users.manage` | Kullanıcı oluşturma, pasifleştirme ve rol düzenleme |
| `system.events.create` | Yeni etkinlik oluşturma ve etkinlik kopyalama |
| `system.audit.view` | Tüm sistemin işlem kayıtlarını görme |
| `system.catalog.manage` | Fakülte ve bölüm listelerini yönetme |

## Kurallar

1. Bütün kontroller sunucuda yapılır. Arayüzde bir düğmenin gizlenmesi güvenlik önlemi sayılmaz.
2. Bir etkinlikte hiçbir rolü olmayan kişi o etkinliğe ait bir adrese girerse 404 alır; etkinliğin varlığı bile sızmaz.
3. Etkinlikte rolü olan ama gerekli izni olmayan kişi 403 alır.
4. Kişiye ait kayıtlarda (başvuru, hakediş, jüri puanı, takım teslimi) sahiplik de kontrol edilir. Başkasının kaydına erişim denemesi 404 döner.
5. Arşivlenmiş etkinlikte yalnızca okuma izinleri çalışır; geçmiş yılların verisi değiştirilemez.
6. Organizatör jüri puanı veremez ve katılımcı adına teslim yapamaz; görevler ayrılığı korunur.
