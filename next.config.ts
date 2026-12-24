import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Sunucu yazılımını yanıt başlığında ilan etme.
  poweredByHeader: false,
  partialPrefetching: true,
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // En büyük yükleme eğitim materyali (25 MB); form alanlarıyla birlikte sınır 30 MB.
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
