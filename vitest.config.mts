import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const alias = { "@": fileURLToPath(new URL("./src", import.meta.url)) };
// Bağlantı adreslerinden biri yerel değilse (ör. canlı veritabanı) hiçbir test başlamaz.
const LOCAL_ONLY = "tests/guard/vitest-global-setup.ts";

export default defineConfig({
  resolve: { alias },
  test: {
    environment: "node",
    projects: [
      {
        resolve: { alias },
        test: { name: "unit", environment: "node", include: ["tests/unit/**/*.test.ts"], globalSetup: [LOCAL_ONLY] },
      },
      {
        // Gerçek PostgreSQL üzerinde çalışır. TEST_DATABASE_URL yoksa testler atlanır (geliştirme verisine dokunulmaz).
        resolve: { alias },
        test: {
          name: "integration",
          environment: "node",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: [LOCAL_ONLY],
          setupFiles: ["tests/integration/setup.ts"],
          // Testler aynı veritabanını kullandığı için dosyalar sırayla çalışır.
          fileParallelism: false,
          testTimeout: 20_000,
        },
      },
    ],
  },
});
