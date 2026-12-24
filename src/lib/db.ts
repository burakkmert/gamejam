import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { poolConfig } from "./db-pool";

// Geliştirme sırasında Next.js dosyaları yeniden yükler; her seferinde
// yeni bağlantı açılmasın diye istemci global değişkende saklanır.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  // Havuz üst sınırı DB_POOL_MAX ile ayarlanır; boşsa sürücünün varsayılanı (lib/db-pool.ts).
  const adapter = new PrismaPg(poolConfig());
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
