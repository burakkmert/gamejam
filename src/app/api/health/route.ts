// Sağlık kontrolü: barındırma servisi ve izleme araçları bu adresi yoklar.
// Veritabanına kısa bir sorgu atar; yanıtta sürüm ya da ortam bilgisi gibi ayrıntı yoktur.

import { NextResponse } from "next/server";
import { connection } from "next/server";
import { prisma } from "@/lib/db";

export async function GET() {
  await connection();
  const started = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json(
      { status: "ok", database: "ok", latencyMs: Date.now() - started },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { status: "degraded", database: "unreachable" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
