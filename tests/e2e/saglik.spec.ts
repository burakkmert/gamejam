// Sağlık kontrolü ucu veritabanına ulaşabildiğini bildirir ve önbelleğe alınmaz.

import { expect, test } from "@playwright/test";

test("sağlık kontrolü veritabanı bağlantısını doğrular", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toContain("no-store");
  const body = await res.json();
  expect(body).toMatchObject({ status: "ok", database: "ok" });
});
