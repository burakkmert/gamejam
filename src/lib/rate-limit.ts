// Veritabanı tabanlı basit hız sınırı. Birden fazla sunucu çalışsa da aynı sayaç kullanılır.

import { prisma } from "@/lib/db";
import { RateLimitError } from "@/lib/errors";

/** Pencere içinde `limit` denemeden fazlası varsa RateLimitError fırlatır; yoksa denemeyi kaydeder. */
export async function consumeRateLimit(key: string, options: { limit: number; windowMs: number }): Promise<void> {
  const since = new Date(Date.now() - options.windowMs);
  const recent = await prisma.rateLimitHit.count({ where: { key, createdAt: { gte: since } } });
  if (recent >= options.limit) throw new RateLimitError();
  await prisma.rateLimitHit.create({ data: { key } });
}

/** Eski sayaç kayıtlarını siler (zamanlanmış işlerden çağrılır). En uzun pencere 1 saattir; 2 gün yeterince güvenli. */
export async function pruneRateLimitHits(now: Date = new Date()): Promise<number> {
  const { count } = await prisma.rateLimitHit.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000) } } });
  return count;
}
