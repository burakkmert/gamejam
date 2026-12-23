import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import localFont from "next/font/local";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { THEME_STORAGE_KEY } from "@/components/theme-key";
import "./globals.css";

// Yazı tipleri projeye gömülüdür (assets/fonts, OFL lisanslı, Latin + Türkçe karakterlere indirgenmiş);
// derleme ve çalışma sırasında dış bir yazı tipi sunucusuna istek gitmez.
// Geist ailesi etkinlik temalarında seçilebildiği için (theme.ts) yine yüklenir.
// Archivo arayüzün ana yazı tipidir. Türkçe'ye özgü harfler (ğ, ş, İ) ikinci dosyadadır; tarayıcı onu yalnızca
// bu harfler için kullanır. Diğer aileler etkinlik temalarında seçilebildiği için yüklenmeye devam eder.
const archivo = localFont({
  src: "../../assets/fonts/Archivo-Variable.woff2",
  variable: "--font-archivo",
  weight: "100 900",
  display: "swap",
  declarations: [
    { prop: "font-stretch", value: "62% 125%" },
    { prop: "unicode-range", value: "U+0000-00FF, U+0131, U+2000-206F" },
  ],
});
const archivoExt = localFont({
  src: "../../assets/fonts/Archivo-Ext-Variable.woff2",
  variable: "--font-archivo-ext",
  weight: "100 900",
  display: "swap",
  // Yedek yazı tipi eklenirse diğer bütün harfleri de o çizerdi; yedek archivo ailesinden gelir.
  adjustFontFallback: false,
  declarations: [
    { prop: "font-stretch", value: "62% 125%" },
    { prop: "unicode-range", value: "U+0100-0130, U+0132-02AF" },
  ],
});
const lexend = localFont({
  src: "../../assets/fonts/Lexend-Variable.woff2",
  variable: "--font-lexend",
  weight: "100 900",
  display: "swap",
});
const fraunces = localFont({
  src: "../../assets/fonts/Fraunces-Variable.woff2",
  variable: "--font-fraunces",
  weight: "100 900",
  display: "swap",
});
const oswald = localFont({
  src: "../../assets/fonts/Oswald-Variable.woff2",
  variable: "--font-oswald",
  weight: "200 700",
  display: "swap",
});
const pixelify = localFont({
  src: "../../assets/fonts/PixelifySans-Variable.woff2",
  variable: "--font-pixelify",
  weight: "400 700",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "BAÜN Game Jam",
    template: "%s · BAÜN Game Jam",
  },
  description: "Balıkesir Üniversitesi oyun geliştirme kampı ve Game Jam yönetim platformu",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f6fd" },
    { media: "(prefers-color-scheme: dark)", color: "#0d0d18" },
  ],
};

// İlk boyamadan önce çalışır: kayıtlı tercih yoksa işletim sisteminin temasını kullanır.
// İçerik sabittir (kullanıcı verisi içermez); güvenlik başlıklarında bu betiğin özeti izinlidir.
const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");var d=t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.classList.toggle("dark",d)}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="tr"
      suppressHydrationWarning
      className={`${archivo.variable} ${archivoExt.variable} ${lexend.variable} ${fraunces.variable} ${pixelify.variable} ${oswald.variable} ${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col font-sans">
        <a
          href="#icerik"
          className="sr-only z-50 rounded-md bg-violet-600 px-3 py-2 text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
        >
          İçeriğe geç
        </a>
        <SiteHeader />
        <div id="icerik" className="flex flex-1 flex-col">
          {children}
        </div>
        <footer className="mt-auto border-t border-zinc-200/80 bg-[color-mix(in_oklab,var(--background)_88%,transparent)] px-6 py-5 backdrop-blur-md text-center text-xs text-zinc-500 dark:border-white/10 dark:text-zinc-400">
          <p>
            Balıkesir Üniversitesi Bilgisayar Mühendisliği <span aria-hidden>·</span> İleri İnternet Programlama
          </p>
          <p className="mt-1">
            <Link href="/belge-dogrula" className="underline-offset-2 hover:text-violet-600 hover:underline dark:hover:text-violet-300">
              Belge doğrula
            </Link>
          </p>
        </footer>
      </body>
    </html>
  );
}
