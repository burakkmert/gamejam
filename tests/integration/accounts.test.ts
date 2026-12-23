import { afterAll, expect, it } from "vitest";
import { cleanupUsers, createUser, db, describeDb } from "./helpers";

const created: string[] = [];
const track = <T extends { id: string }>(u: T) => (created.push(u.id), u);
afterAll(() => cleanupUsers(created));

describeDb("profil düzenleme (veritabanı)", () => {
  it("ad, telefon ve öğrenci numarasını kaydeder ve işlem kaydı oluşturur", async () => {
    const { updateProfile } = await import("@/modules/accounts/profile");
    const { profileSchema } = await import("@/modules/accounts/profile-rules");
    const prisma = await db();
    const user = track(await createUser());

    await updateProfile(user.id, profileSchema.parse({ name: "Ayşe Yılmaz", phone: "0532 111 22 33", studentNumber: "" }));

    const saved = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(saved).toMatchObject({ name: "Ayşe Yılmaz", phone: "05321112233", studentNumber: null });
    const log = await prisma.auditLog.findFirst({ where: { entityId: user.id, action: "user.profile.update" } });
    expect(log?.actorId).toBe(user.id);
  });

  it("başka hesapta kayıtlı öğrenci numarasını reddeder", async () => {
    const { updateProfile } = await import("@/modules/accounts/profile");
    const number = String(Date.now()).slice(-10);
    const a = track(await createUser());
    const b = track(await createUser());
    await updateProfile(a.id, { name: a.name, phone: null, studentNumber: number });
    await expect(updateProfile(b.id, { name: b.name, phone: null, studentNumber: number })).rejects.toThrow(/başka bir hesapta/);
  });
});

describeDb("hesap pasifleştirme (veritabanı)", () => {
  it("pasifleştirir, oturumları kapatır ve yeniden etkinleştirir", async () => {
    const { setUserActive } = await import("@/modules/accounts/profile");
    const prisma = await db();
    const admin = track(await createUser({ isSystemAdmin: true }));
    const target = track(await createUser());
    await prisma.session.create({ data: { id: `s-${target.id}`, userId: target.id, expiresAt: new Date(Date.now() + 3_600_000) } });

    await setUserActive(admin.id, target.id, false);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).isActive).toBe(false);
    expect(await prisma.session.count({ where: { userId: target.id } })).toBe(0);

    await setUserActive(admin.id, target.id, true);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).isActive).toBe(true);
    const actions = await prisma.auditLog.findMany({ where: { entityId: target.id }, orderBy: { createdAt: "asc" }, select: { action: true } });
    expect(actions.map((a) => a.action)).toEqual(["user.deactivate", "user.activate"]);
  });

  it("yönetici kendi hesabını pasifleştiremez", async () => {
    const { setUserActive } = await import("@/modules/accounts/profile");
    const admin = track(await createUser({ isSystemAdmin: true }));
    await expect(setUserActive(admin.id, admin.id, false)).rejects.toThrow(/Kendi hesabınızı/);
  });

  it("pasifleşen kullanıcı giriş yapamaz", async () => {
    const { setUserActive } = await import("@/modules/accounts/profile");
    const { hashPassword } = await import("@/lib/auth/password");
    const { loginService } = await import("@/modules/auth/login-store");
    const prisma = await db();
    const admin = track(await createUser({ isSystemAdmin: true }));
    const target = track(await createUser());
    await prisma.user.update({ where: { id: target.id }, data: { passwordHash: await hashPassword("Test-Sifre-12345"), emailVerifiedAt: new Date() } });

    await setUserActive(admin.id, target.id, false);
    const attempt = { email: target.email, password: "Test-Sifre-12345", ipAddress: "198.51.100.10" };
    await expect(loginService.login(attempt)).rejects.toThrow(/pasif|devre dışı|aktif/i);
    // Karşılaştırma: aynı şifreyle, hesap etkin olsaydı giriş başarılı olurdu.
    await setUserActive(admin.id, target.id, true);
    await expect(loginService.login(attempt)).resolves.toMatchObject({ user: { id: target.id } });
    await prisma.session.deleteMany({ where: { userId: target.id } });
    await prisma.loginAttempt.deleteMany({ where: { email: target.email } });
  });
});

describeDb("kullanıcı listesi (veritabanı)", () => {
  it("sunucu tarafında arar, filtreler ve sayfalar", async () => {
    const { listUsers } = await import("@/modules/accounts/profile");
    const tag = `Liste${Date.now()}`;
    for (let i = 0; i < 23; i++) track(await createUser({ name: `${tag} ${String(i).padStart(2, "0")}`, isActive: i % 4 !== 0 }));

    const first = await listUsers({ q: tag, status: "all", page: 1 });
    expect(first.total).toBe(23);
    expect(first.pages).toBe(2);
    expect(first.rows).toHaveLength(20);
    const second = await listUsers({ q: tag, status: "all", page: 2 });
    expect(second.rows).toHaveLength(3);
    expect(new Set([...first.rows, ...second.rows].map((r) => r.id)).size).toBe(23);

    expect((await listUsers({ q: tag, status: "inactive", page: 1 })).total).toBe(6);
    expect((await listUsers({ q: tag.toLowerCase(), status: "active", page: 1 })).total).toBe(17);
    // Aralık dışı sayfa son sayfaya sıkıştırılır.
    expect((await listUsers({ q: tag, status: "all", page: 99 })).page).toBe(2);
  });
});
