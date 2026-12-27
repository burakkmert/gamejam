# Testler

Testler dört katmandadır. Son çalıştırmanın sonuçları ve kritik kabul testlerinin (KT-01 … KT-24) tek tek
durumu [test-report.md](test-report.md) dosyasındadır; bu dosya her çalıştırmada otomatik üretilir.

| Komut | Ne çalışır |
| --- | --- |
| `npm run test` | Birim + entegrasyon testleri |
| `npm run test:unit` | Birim testleri (`tests/unit`): saf iş kuralları, veritabanı gerekmez |
| `npm run test:integration` | Entegrasyon testleri (`tests/integration`): gerçek PostgreSQL üzerinde servis katmanı, kabul testleri ve ölçümlü eş zamanlılık testleri |
| `npm run test:e2e` | Uçtan uca testler (`tests/e2e`): Playwright ile gerçek tarayıcıda masaüstü ve telefon görünümü |
| `npm run test:perf` | HTTP yük testi (`tests/perf/load.mjs`): çalışan sunucuya eş zamanlı istekler |
| `npm run test:report` | Yukarıdaki sonuçlardan `docs/test-report.md` dosyasını üretir |

## Katmanlar

**Birim testleri** iş kurallarını veritabanı olmadan sınar: puan ağırlıkları, kontenjan, takım dağıtımı,
yoklama ve devamsızlık eşikleri, dosya imzası, güvenlik başlıkları, tema kontrastı gibi.

**Entegrasyon testleri** servis katmanını gerçek bir PostgreSQL veritabanında çalıştırır. Kritik kabul
testleri `tests/integration/acceptance` altındadır; her biri yönergedeki numarasıyla adlandırılmıştır
(ör. `KT-02 Son kontenjan için iki eş zamanlı kabul kotayı aşmaz`). Yalnızca dış servisler taklit edilir:
dosya deposu (S3) ve oturum çerezi. Zararlı dosya testi (KT-19) için test içinde küçük bir sahte ClamAV
sunucusu açılır. Veritabanı kuralları, satır kilitleri ve değiştirilemezlik tetikleyicileri gerçektir.

**Ölçümlü eş zamanlılık testleri** (`tests/integration/perf`): 40 öğrenci aynı anda başvurur, 10 takım
aynı anda beşer sürüm yükler. Hiçbir kaydın kaybolmadığı ya da mükerrer olmadığı, sürüm numaralarının
çakışmadığı doğrulanır. İşlem süreleri (p50/p95) `reports/perf-service.json` dosyasına yazılır. Bu test,
sürüm yüklemede kilit tutan işlemin ikinci bir veritabanı bağlantısı beklediği bir hatayı ortaya çıkardı.
Yük altında bağlantı havuzu tükeniyordu; düzeltildi (`getJamTiming` artık işlemin kendi bağlantısını kullanır).

**Zamanlanmış işler** (`tests/integration/scheduled-jobs.test.ts`): işler aynı anda ve arka arkaya
çalıştırılır; her e-posta, hatırlatma ve davet bir kez gider, iki davetin süresi aynı anda dolsa da iki yer
de sıradaki yedeklerle dolar. `BACKGROUND_JOBS=cron` ile GitHub özeti de bu işte yenilenir.

**Veri saklama ve yedek** testleri: `tests/integration/retention.test.ts` saklama süresi dolan verinin
silindiğini, korunması gerekenin kaldığını ve depo kesintisinde işin yarım bırakmadığını sınar. Yedekleme
ve geri yükleme CI'da her gönderimde tatbik edilir ([backup.md](backup.md)).

**Uçtan uca testler** örnek veriyle kurulmuş uygulamada gerçek tarayıcıda çalışır. Kapsadıkları:
- giriş ve çıkış, geçici şifreyle zorunlu şifre değişikliği (KT-05);
- başkasının transkriptine ve yetkisiz etkinliğe erişim (KT-06, KT-07), başkasının ücreti (KT-18);
- başvuru ve galeri akışları, odaya giriş ve dönüş, takvim dosyası, telefonda menü ve taşma kontrolü;
- role göre ekranlar, ekip kaydı ve onayı, davetle hesap açma (e-posta Mailpit'ten okunur);
- doğrulama mailine ulaşamayan kişi: kayıt formunda ve ayarlarda kişisel e-posta seçeneğinin olmaması, kayıttan sonra
  doğrulama ekranı, "Tekrar gönder", kayıt oturumunda şifresiz / girişte şifreyle kişisel adrese geçiş, eski bağlantının
  geçersiz olması, girişin kişisel adresle yapılması, genel çakışma mesajı, ekip kaydında aynı ekran, transkriptle başvuru,
  doğrulanmadan kabulün reddedilmesi ve organizatörün doğrulaması;
- kritik işlem onay penceresi (klavye, Esc, odak dönüşü), etkinlik temasının alt sayfalarda görünmesi;
- yükleme ilerlemesi (ağ yavaşlatılarak gerçek yüzdeler) ve 12 MB'lık dosyanın bozulmadan saklanması;
- güvenlik başlıkları ve sağlık kontrolü ucu.

Her sayfada axe ile WCAG 2.1 AA erişilebilirlik taraması yapılır, açık ve koyu temada. Ciddi ya da kritik
bulgu testi düşürür.

**Yük testi** her sanal kullanıcıya ayrı bir istemci adresi verir; IP başına hız sınırı ölçümü bozmaz.
Varsayılan 10 kullanıcı, 20 saniyedir (`PERF_USERS`, `PERF_SECONDS`, `PERF_BASE_URL` ile değişir).
Eşikler: sayfa başına p95 ≤ 1500 ms ve hata oranı ≤ %1 (`PERF_P95_MS`, `PERF_ERROR_RATE`).

## Yerelde çalıştırma

Test veritabanı geliştirme verisinden ayrıdır (`docker compose` içindeki `db-test`, port 5433, bellekte
çalışır). Adresi `TEST_DATABASE_URL` ile verilir; bu değişken yoksa entegrasyon testleri "atlandı" olarak
raporlanır ve geliştirme verisine dokunulmaz.

```bash
docker compose up -d db db-test storage
export TEST_DATABASE_URL=postgresql://gamejam:gamejam_dev@localhost:5433/gamejam_test
DATABASE_URL=$TEST_DATABASE_URL npx prisma migrate deploy

# Birim + entegrasyon (JSON sonuç rapor için)
npx vitest run --reporter=default --reporter=json --outputFile=reports/vitest.json

# Uçtan uca: örnek veri ve üretim derlemesi gerekir; Playwright sunucuyu kendisi başlatır
npm run db:seed && npm run build
npx playwright install chromium
npm run test:e2e

# Yük testi (sunucu açıkken) ve rapor
npm run start &
npm run test:perf
npm run test:report
```

Hazır bir Chrome kullanmak için `PLAYWRIGHT_CHROME_PATH`, zaten çalışan yerel bir sunucuya karşı denemek için
`E2E_BASE_URL` verilebilir.

**Testler yalnızca yerel servislere bağlanır.** Vitest ve Playwright başlamadan önce
`tests/guard/local-only.ts` bağlantı adreslerine bakar: `DATABASE_URL`, `TEST_DATABASE_URL`, `DIRECT_URL`,
`S3_ENDPOINT`, `SUPABASE_URL`, `SMTP_HOST`, `MAILPIT_URL`, `CLAMAV_HOST`, `APP_URL`, `GAMES_ORIGIN`, `E2E_BASE_URL`.
Biri `localhost`, `127.x.x.x`, `::1` ya da `*.localhost` değilse testler hiç başlamadan durur ve hata iletisi
yalnızca değişkenin adını ve sunucu adını yazar (değeri yazmaz). Uçtan uca testlerde `next start`'ın kendiliğinden
yüklediği `.env`, `.env.production`, `.env.local` ve `.env.production.local` dosyaları da denetlenir. Canlı ayarlar
`.env.canli` dosyasında durur; Next.js o dosyayı yüklemez ve testler ona hiç bakmaz. Playwright'ın HTML raporu `reports/e2e-html` altındadır; başarısız testlerin
ekran görüntüsü ve izleri `test-results` altına yazılır.

Davet akışının uçtan uca testi (`tests/e2e/davet.spec.ts`), davet bağlantısını e-postadan okur. Bağlantı
ekranda ve veritabanında bulunmaz; bu yüzden e-posta gerçek SMTP'ye gider ve Mailpit'in API'sinden alınır.
Mailpit'in adresi `MAILPIT_URL` ile verilir; verilmezse `http://localhost:${MAIL_UI_PORT:-8025}` kullanılır.
CI'da Mailpit `e2e` işine servis olarak eklenmiştir. Yerelde Docker portları değiştirildiyse testi
`MAIL_UI_PORT` ile çalıştırın.

Her test kendi kayıtlarını benzersiz adlarla oluşturur ve sonunda siler. Değiştirilemez tablolardaki
(oyun sürümü, jüri puanı, hakediş) test kayıtları, yalnızca test temizliği sırasında ve tek bir işlem
içinde tetikleyiciler kapatılarak silinir. Dosyalar aynı veritabanını paylaştığı için sırayla çalışır.

## CI

`.github/workflows/ci.yml` her gönderimde şu işleri çalıştırır:
- `security`: bağımlılık açıkları ve sızan anahtar taraması;
- `check`: lint, tip kontrolü, birim ve entegrasyon testleri, derleme;
- `e2e`: örnek veriyle uçtan uca testler, yük testi ve test raporu.

`e2e` işi raporu iş özetine yazar. Rapor ile Playwright çıktıları "test-raporu" adıyla indirilebilir.
