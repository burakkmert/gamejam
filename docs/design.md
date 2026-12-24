# Arayüz tasarımı

## Tasarım sistemi

- **Renkler:** Oyun odasının paleti `src/app/globals.css` içindeki `--oda-*` değişkenlerindedir: lacivert
  zemin (`--oda-zemin`), neon yeşil vurgu (`--oda-neon`), mor, pembe, mavi ve turuncu yardımcı renkler.
  Kart, kenar, metin ve girdi renkleri açık ve koyu tema için ayrı tanımlanır. Tailwind'in nötr tonları
  (`zinc-*`) aynı dosyada bu palete çevrilir, böylece bütün sayfalar aynı görünümü paylaşır.
- **Kontrast:** İkincil metin tonları WCAG AA (4.5:1) eşiğini açık ve koyu zeminde sağlar. Etkinlik
  temalarında yazı rengi zeminin parlaklığına göre seçilir (`readableTextOn`, `src/modules/events/theme.ts`).
- **Yazı tipleri** (`assets/fonts`, OFL lisanslı, Latin ve Türkçe karakterlere indirgenmiş WOFF2):
  - Archivo (geniş ve normal kesim): gövde ve başlıklar (`--font-sans`, `--font-display`);
  - Pixelify Sans: etiketler ve küçük oyun dokunuşları;
  - etkinlik temalarının başlık yazı tipi dokuz seçenekten seçilir (`FONT_OPTIONS`,
    `src/modules/events/theme.ts`): Lexend, Oswald, Fraunces, Pixelify ve Geist gömülüdür; Inter, Serif,
    Mono ve Yuvarlak sistem yazı tiplerine düşer.

  Derleme ve çalışma sırasında dış bir yazı tipi sunucusuna istek gitmez.
- **Açık/koyu tema:** Tailwind'in `dark:` varyantı `<html class="dark">` sınıfına bağlıdır. İlk boyamadan
  önce küçük bir betik kayıtlı tercihi (`localStorage["gj-tema"]`) ya da işletim sisteminin temasını
  uygular; sayfa açılırken yanıp sönmez. Düğme: `src/components/theme-toggle.tsx`. Oda görseli de temaya
  göre değişir (gündüz `public/room/oda-gunduz.webp`, gece `public/room/oda.webp`).
- **Onay penceresi:** Geri dönüşsüz düğmeler (`SubmitButton`, `variant="danger"` ya da `confirm`) önce ne
  olacağını anlatan bir `<dialog>` açar ve "Vazgeç" / "Evet" sorar (`src/components/form.tsx`, `.gj-onay`).
- **Yükleme ilerlemesi:** Dosya yüklenen formlarda yüzde gösteren çubuk (`.gj-ilerleme`); yüzde tarayıcının
  gerçek yükleme olayından gelir.

## Üst menü: konsolun ön yüzü

`src/components/site-header.tsx`, `nav-links.tsx`, `mobile-menu.tsx`, `console-bar.css`.

- Menü bağlantıları yuvaya takılan kasetlerdir. Her kasetin rengi ve 8×8 piksel resmi
  `src/components/cassettes.tsx` içindedir. Bulunulan sayfanın kaseti yuvaya oturur, ışığı yanar.
- Alttaki ışık şeridi etkinliğin aşamasına göre renk değiştirir.
- Bağlantılar role göre değişir (`src/components/site-links.ts`): ziyaretçi ve öğrencide "Oyuna Katıl"
  ya da jam sırasında "Oyununu Teslim Et"; görevlilerde aynı yerde rolün ana işi (Yönetim, Eğitimlerim,
  Değerlendirme, Rol İsteğim). Diğerleri: Görev Haritası, Oyun Salonu, Kupa Odası, Anı Duvarı, Kayıtlı Oyunlar.
- Telefonda menü kaset tepsisi olarak açılır.

## Ana sayfa: oyun odası

`src/components/room/` — `room-section.tsx` (sunucu: veriyi okur), `room-data.ts`, `room-scene.tsx`
(istemci: kamera, hareket, ses), `room.css`.

- **Sahne:** Konsolda oyun oynayan bir çocuğun odası. Oda görseli 4480×1840 pikseldir; bütün konumlar bu
  pikseller üzerinden verilir (`geometry.ts`, saf ve birim testli).
- **Bölgeler ve bağlantıları:** Her bölge gerçek bir `<a href>` bağlantısıdır. Normal tıklamada kamera
  yaklaşır ve gerçek veriyle dolu panel açılır; JavaScript kapalıyken ya da yeni sekmede sayfaya gider.

  | Bölge | Odadaki adı | Bağlantı |
  |---|---|---|
  | Masa | Oyuna Katıl / Oyununu Teslim Et / rolün işi | Başvuru, oyun teslimi ya da panel |
  | Görev haritası | Görev Haritası | Etkinlik takvimi ve eğitimler |
  | Atari makineleri | Oyun Salonu | `/oyunlar` |
  | Kupa dolabı | Kupa Odası | Etkinliğin sonuçları |
  | Fotoğraf ipi | Anı Duvarı | Galeri ve canlı duvar |
  | Kaset rafı | Kayıtlı Oyunlar | `/arsiv` |
  | TV | Ana Sahne | Etkinlik sayfası |

- **TV:** Ok tuşları, Enter ve Esc ile gezilen bir menüdür. Arka plan çizimleri `tv-scenes.ts`'te, tuvale
  çizilir; içerik ve bağlantılar HTML katmanındadır. TV'de "Bug Avı" adlı küçük bir labirent oyunu
  (`bug-hunt.ts`) yalnızca açılınca yüklenir. Kaset raftan seçilen yayınlanmış oyun TV'de açılır.
- **Gerçek veri:** Geri sayım, aşama çizelgesi, son kazananlar, öne çıkan oyunlar, galeri fotoğrafları ve
  program oturumları sunucudaki mevcut okuma fonksiyonlarından gelir (`room-data.ts`); görünürlük
  kuralları aynıdır, burada yeni kural yazılmaz.
- **Ses:** Dosya yok, kısa sesler Web Audio ile tarayıcıda üretilir (`sound.ts`). Ses kapalı başlar;
  tercih `localStorage["gj-ses"]` içinde saklanır.
- **Erişilebilirlik:**
  - Bölgeler Tab ile gezilir, her birinin erişilebilir adı vardır; geri sayım `role="timer"`.
  - "Hareketi azalt" tercihinde odadaki bütün animasyon ve geçişler durur.
  - JavaScript kapalıyken oda gizlenir, bölgeler kart listesi olarak gösterilir.
- **Telefon:** Sahnenin altında yedi oda kartı durur (doğrudan sayfaya giden bağlantılar). Dik ekranda
  TV için bir oyun kolu çıkar; eşya paneli odanın altında açılır.

## Alt sayfalar

- **Öğrenci sayfalarının başı** (`src/components/room/page-head.tsx`, `page.css`): sayfanın odadaki
  eşyasından küçük bir iz, eşyanın adı ve "Odaya dön" bağlantısı, altında sayfa başlığı.
- **Etkinlik teması:** Etkinlik sayfası etkinliğin kendi renk, yazı tipi ve logosuyla çizilir. Başvuru,
  program, galeri, sonuçlar, takım ve jam sayfalarının başında aynı temayla bir şerit vardır
  (`src/components/event-theme-band.tsx`). Tema okuma `modules/events/theme-loader.ts`, CSS değişkenleri
  `modules/events/theme-style.ts` içindedir. Ziyaretçi etkinliğin yayınlanmış tema sürümünü görür;
  arşivlenen etkinlik kendi sürümüyle kalır.
- **Yönetim sayfaları:** Aynı paletin sade hâli; tablolar telefonda yana kaydırılır.
- **Arşiv ve 404:** Arşiv sayfası sayaçları ve raf düzeni `src/components/rooms/` içindedir. 404 sayfası
  piksel kampüs çizimini kullanır (`src/components/studio/campus-scene.tsx`, `src/components/pixel/`).
- **Başvuru formu:** Formun yanında karakter kartı (`src/components/room/character-card.tsx`) yalnızca
  süstür; formu okur, alan eklemez, sunucuya bir şey göndermez.

## Öne çıkan etkinlik ve geri sayım

Kurallar `src/modules/events/featured.ts` içindedir ve birim testleri vardır.

- **Öne çıkan etkinliğin seçimi**, sırasıyla:
  1. başvurusu açık etkinlik,
  2. başka bir aşaması açık etkinlik,
  3. sıradaki aşaması en yakın başlayan etkinlik,
  4. en son oluşturulan etkinlik.
- **Geri sayım:** Odadaki saat, açık aşamanın bitişini, açık aşama yoksa sıradaki aşamanın başlangıcını gösterir.
- **Sayılar:** Ana sayfadaki sayılar yalnızca toplamdır (onaylı katılımcı, takım, yayınlanan oyun, arşivdeki
  etkinlik). Kişisel veri seçilmez.
