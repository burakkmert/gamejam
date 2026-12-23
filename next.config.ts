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
