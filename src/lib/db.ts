import { PrismaPg } from "@prisma/adapter-pg";
import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";
import { PrismaClient } from "@/generated/prisma/client";
import { poolConfig } from "./db-pool";

// Geliştirme sırasında Next.js dosyaları yeniden yükler; her seferinde
// yeni bağlantı açılmasın diye istemci global değişkende saklanır.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  // Havuz üst sınırı DB_POOL_MAX ile ayarlanır; boşsa Vercel'de küçük bir sınır, başka yerde sürücünün
  // varsayılanı (lib/db-pool.ts).
  const pool = new Pool(poolConfig());
  // Vercel: kopya askıya alınmadan önce boştaki bağlantılar kapatılır; Supabase'in bağlantı sınırı dolmaz.
  if (process.env.VERCEL) attachDatabasePool(pool);
  return new PrismaClient({ adapter: new PrismaPg(pool) });
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
