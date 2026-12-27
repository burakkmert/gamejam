import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Sunucu yazılımını yanıt başlığında ilan etme.
  poweredByHeader: false,
  // Sertifika ve rapor PDF'lerine gömülen yazı tipleri dosyadan okunur (process.cwd()/assets/fonts). Vercel'de
  // sunucu fonksiyonuna yalnızca izlenen dosyalar girer; bu yüzden yazı tipleri her fonksiyona açıkça eklenir.
  outputFileTracingIncludes: {
    "/*": ["./assets/fonts/DejaVuSans.ttf", "./assets/fonts/DejaVuSans-Bold.ttf"],
  },
  partialPrefetching: true,
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // En büyük yükleme eğitim materyali (25 MB); form alanlarıyla birlikte sınır 30 MB. Vercel'de dosyalar bu
    // yoldan değil, tarayıcıdan depoya doğrudan yüklenir (lib/storage/direct-upload.ts); bu sınır JavaScript kapalı
    // ve yerel/kapsayıcı kurulum içindir.
    serverActions: {
      bodySizeLimit: "30mb",
    },
    // proxy.ts (istek ön kontrolü) olduğu için Next.js her isteğin gövdesini proxy için tamponlar ve
    // varsayılan olarak 10 MB'ta keser; daha büyük yüklemeler bozuk ulaşır. Sınır server action ile aynı.
    proxyClientMaxBodySize: "30mb",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
