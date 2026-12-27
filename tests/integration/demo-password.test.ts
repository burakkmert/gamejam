// npm run demo:password'ün veritabanı adımı: yalnızca örnek veri hesapları değişir, oturumları kapanır,
// başka hiçbir hesaba (aynı alan adındaki test hesapları dahil) dokunulmaz, yeni@ zorunluluğu kalır.

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { cleanupUsers, createUser, db, describeDb } from "./helpers";

const SEED = ["admin@gamejam.local", "yeni@gamejam.local", "jam1@ogr.gamejam.local"];

describeDb("demo şifresini değiştirme", () => {
  const created: string[] = [];
  const restore: { id: string; passwordHash: string | null; mustChangePassword: boolean }[] = [];
  let otherIds: string[] = [];

  beforeAll(async () => {
    const prisma = await db();
    for (const email of SEED) {
      const existing = await prisma.user.findUnique({ where: { email }, select: { id: true, passwordHash: true, mustChangePassword: true } });
      if (existing) {
        restore.push(existing);
        if (email === "yeni@gamejam.local") await prisma.user.update({ where: { id: existing.id }, data: { mustChangePassword: true } });
        continue;
      }
      const user = await prisma.user.create({
        data: { email, name: `Demo ${email}`, passwordHash: "eski-ozet", mustChangePassword: email === "yeni@gamejam.local" },
      });
      created.push(user.id);
    }
    // Aynı alan adında ama örnek veride olmayan hesap ve başka bir adres: dokunulmamalı.
    const sameDomain = await createUser();
    const outside = await prisma.user.create({ data: { email: `gercek-${randomUUID().slice(0, 8)}@ornek.edu.tr`, name: "Gerçek Kişi", passwordHash: "gercek-ozet" } });
    await prisma.user.update({ where: { id: sameDomain.id }, data: { passwordHash: "test-ozet" } });
    otherIds = [sameDomain.id, outside.id];
    created.push(...otherIds);

    const all = await prisma.user.findMany({ where: { OR: [{ email: { in: SEED } }, { id: { in: otherIds } }] }, select: { id: true } });
    for (const u of all) {
      await prisma.session.create({ data: { id: `demo-pw-${randomUUID()}`, userId: u.id, expiresAt: new Date(Date.now() + 3_600_000) } });
    }
  });

  afterAll(async () => {
    const prisma = await db();
    for (const r of restore) await prisma.user.update({ where: { id: r.id }, data: { passwordHash: r.passwordHash, mustChangePassword: r.mustChangePassword } });
    await prisma.session.deleteMany({ where: { id: { startsWith: "demo-pw-" } } });
    await prisma.auditLog.deleteMany({ where: { action: "user.demo_password_changed_cli" } });
    await cleanupUsers(created);
  });

  it("yalnızca örnek veri hesaplarının şifresi değişir ve oturumları kapanır", async () => {
    const prisma = await db();
    const { changeDemoPasswords } = await import("../../scripts/lib/demo-password-apply");

    const result = await changeDemoPasswords(prisma, "yeni-ozet");
    expect(result.changed).toBeGreaterThanOrEqual(SEED.length);
    expect(result.sessions).toBeGreaterThanOrEqual(SEED.length);

    const seed = await prisma.user.findMany({ where: { email: { in: SEED } }, select: { email: true, passwordHash: true, mustChangePassword: true } });
    expect(seed).toHaveLength(SEED.length);
    for (const u of seed) expect(u.passwordHash, u.email).toBe("yeni-ozet");
    expect(seed.find((u) => u.email === "yeni@gamejam.local")?.mustChangePassword).toBe(true);
    expect(seed.find((u) => u.email === "admin@gamejam.local")?.mustChangePassword).toBe(false);
    expect(await prisma.session.count({ where: { user: { email: { in: SEED } } } })).toBe(0);

    const others = await prisma.user.findMany({ where: { id: { in: otherIds } }, select: { passwordHash: true } });
    expect(others.map((o) => o.passwordHash).sort()).toEqual(["gercek-ozet", "test-ozet"]);
    expect(await prisma.session.count({ where: { userId: { in: otherIds } } })).toBe(2);

    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "user.demo_password_changed_cli" }, orderBy: { createdAt: "desc" } });
    expect(audit.after).toEqual({ accounts: result.changed });
    expect(JSON.stringify(audit)).not.toContain("yeni-ozet");
  });

  it("listede hesap yoksa hiçbir şey değişmez", async () => {
    const prisma = await db();
    const { changeDemoPasswords } = await import("../../scripts/lib/demo-password-apply");
    const before = await prisma.auditLog.count({ where: { action: "user.demo_password_changed_cli" } });
    expect(await changeDemoPasswords(prisma, "baska-ozet", ["olmayan@gamejam.local"])).toEqual({ changed: 0, sessions: 0 });
    expect(await prisma.auditLog.count({ where: { action: "user.demo_password_changed_cli" } })).toBe(before);
  });
});
