// /api/yukleme: başka kökenden ya da Origin başlığı olmadan gelen istek ve tanımsız işlem reddedilir;
// bu durumlarda form action'ı hiç çalışmaz.

import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

const APP = process.env.APP_URL ?? "http://localhost:3000";

async function post(query: string, headers: Record<string, string>) {
  const { POST } = await import("@/app/api/yukleme/route");
  const form = new FormData();
  form.set("caption", "deneme");
  const res = await POST(new NextRequest(`${APP}/api/yukleme?${query}`, { method: "POST", body: form, headers }));
  return { status: res.status, body: (await res.json()) as { message?: string } };
}

describe("/api/yukleme", () => {
  it("Origin başlığı yoksa 403", async () => {
    const { status, body } = await post("islem=galeri&a=e1", {});
    expect(status).toBe(403);
    expect(body.message).toMatch(/bu siteden/);
  });

  it("başka kökenden gelen istek 403", async () => {
    expect((await post("islem=galeri&a=e1", { origin: "https://evil.example.com" })).status).toBe(403);
  });

  it("tanımsız işlem ya da yanlış argüman sayısı 400", async () => {
    expect((await post("islem=sil&a=e1", { origin: APP })).status).toBe(400);
    expect((await post("islem=galeri&a=e1&a=e2", { origin: APP })).status).toBe(400);
  });
});
