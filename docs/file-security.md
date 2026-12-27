# Dosya güvenliği

Her yükleme `storeUpload` içinden geçer ve sırasıyla şu kontrollerden geçer:

1. **İzinli tür ve imza:** Dosyanın uzantısına değil ilk baytlarına (magic bytes) bakılır. Her yükleme türünün kendi izinli biçimleri ve boyut sınırı vardır:

   | Tür | Biçim | En fazla |
   | --- | --- | --- |
   | Transkript | PDF | 10 MB |
   | Görsel | PNG, JPG, WEBP | 5 MB |
   | Materyal | PDF, ZIP, PNG, JPG, MP4 | 25 MB |
   | Oyun | ZIP | 25 MB |
   | Video | MP4 | 25 MB |

   SVG bilerek kabul edilmez, çünkü içinde çalıştırılabilir kod bulunabilir.
2. **Kota:** kişi başına toplam 500 MB.
3. **Zararlı içerik taraması (kabul testi 19):**
   - Dosya depolamaya yazılmadan önce ClamAV'a (clamd, `INSTREAM`) gönderilir; ClamAV zip arşivlerinin içine de bakar.
   - Zararlı bulunursa yükleme reddedilir ve kullanıcı "Dosyada zararlı içerik bulundu" mesajını görür.
   - Tarayıcıya ulaşılamazsa yükleme yine reddedilir ("kapalıyken güvenli"): taranmamış dosya kabul edilmez.
   - `CLAMAV_HOST` boşsa tarama yapılmaz (birim testler, CI ve canlı yayın: Vercel fonksiyonlarında ClamAV çalışmaz,
     bkz. [known-limitations.md](known-limitations.md)). KT-19, clamd protokolünü konuşan sahte bir tarayıcıyla denenir.
4. **Depolama:** Dosya adı kullanıcıdan alınmaz; depolamada rastgele UUID kullanılır, orijinal ad yalnızca veritabanında tutulur.
5. **Erişim:** Özel dosyalar yalnızca yetki kontrolünden sonra üretilen 5 dakikalık imzalı bağlantıyla açılır.

## HTML5 oyunlar

HTML5 oyun zip'i açılmadan önce taranır. Ek kontroller:

- zip bombası,
- `../` ile dışarı çıkan yollar,
- izin verilmeyen uzantılar,
- ayrı köken ve sandbox.

Ayrıntılar: [games.md](games.md).

## Yerelde ClamAV

```
docker compose up -d clamav
```

ClamAV ilk açılışta virüs imzalarını indirir; hazır olması 1–3 dakika sürer. `.env` dosyasında şu satırlar olmalı:

```
CLAMAV_HOST="localhost"
CLAMAV_PORT="3310"
```

**Deneme:** Herkesin kullandığı zararsız EICAR test dosyasını bir zip'e koyup eğitim materyali olarak yükleyin. Yükleme "zararlı içerik" hatasıyla reddedilmelidir.

## GitHub kesintisi (kabul testi 21)

GitHub API'ye ulaşılamazsa başvuru ve değerlendirme çalışmaya devam eder:

- İstemci hata fırlatmaz, `unavailable` döner.
- Aday puanında GitHub "bekliyor" görünür.

Bu davranış `tests/unit/scoring.test.ts` içinde test edilir.
