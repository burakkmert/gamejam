// Kritik kabul testleri 10–13: takım üretimi, yarışma teması, ayrılan üye, teslim süresi.

import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { db, describeDb } from "../helpers";
import { application, cleanup, event, game, hoursFromNow, member, team } from "./fixtures";
import { signIn, signOut } from "./session-mock";

vi.mock("@/lib/auth/server", async (orig) => (await import("./session-mock")).mockAuthServer(await orig<object>()));

afterAll(cleanup);
beforeEach(signOut);

/** Katılımı onaylanmış (CONFIRMED) ve PARTICIPANT rolü olan kişi. */
async function confirmed(eventId: string, category: "PROGRAMMER" | "DESIGNER") {
  const prisma = await db();
  const { user } = await member(eventId, "PARTICIPANT");
  await application(eventId, { userId: user.id, category, status: "CONFIRMED" });
  return prisma.user.findUniqueOrThrow({ where: { id: user.id } });
}

describeDb("KT-10 Yetersiz tasarımcıda tutarsız takım üretilmez", () => {
  it("her takıma 1 tasarımcı gerekirken tasarımcı yoksa hiçbir takım ya da önizleme kaydedilmez", async () => {
    const { createPreviewRun } = await import("@/modules/teams/service");
    const prisma = await db();
    const e = await event({ settings: { teamCount: 2, programmersPerTeam: 2, designersPerTeam: 1 } });
    const { actor } = await member(e.id, "ORGANIZER");
    for (let i = 0; i < 4; i++) await confirmed(e.id, "PROGRAMMER");

    await expect(createPreviewRun(actor)).rejects.toThrow(/tasarımcı/i);
    expect(await prisma.teamGenerationRun.count({ where: { eventId: e.id } })).toBe(0);
    expect(await prisma.team.count({ where: { eventId: e.id } })).toBe(0);
  });

  it("yeterli kişi varsa her takım kurala uyar ve herkes bir kez yer alır", async () => {
    const { createPreviewRun } = await import("@/modules/teams/service");
    const e = await event({ settings: { teamCount: 2, programmersPerTeam: 2, designersPerTeam: 1 } });
    const { actor } = await member(e.id, "ORGANIZER");
    for (let i = 0; i < 4; i++) await confirmed(e.id, "PROGRAMMER");
    for (let i = 0; i < 2; i++) await confirmed(e.id, "DESIGNER");

    const run = await createPreviewRun(actor);
    const teams = run.result as { members: { userId: string; category: string }[] }[];
    expect(teams).toHaveLength(2);
    for (const t of teams) {
      expect(t.members.filter((m) => m.category === "PROGRAMMER")).toHaveLength(2);
      expect(t.members.filter((m) => m.category === "DESIGNER")).toHaveLength(1);
    }
    const all = teams.flatMap((t) => t.members.map((m) => m.userId));
    expect(new Set(all).size).toBe(all.length);
  });
});

describeDb("KT-11 Yarışma teması erken okunamaz", () => {
  it("açıklanma zamanından önce katılımcıya başlık ve açıklama dönmez; organizatör görür; zamanı gelince herkes görür", async () => {
    const { saveJamTheme, themeFor } = await import("@/modules/jam/service");
    const e = await event();
    const { actor: organizer } = await member(e.id, "ORGANIZER");
    const { actor: participant, user: p } = await member(e.id, "PARTICIPANT");
    const revealAt = hoursFromNow(2);
    await saveJamTheme(organizer, { title: "Gizli Tema: Zaman Döngüsü", description: "Her tur aynı dakikayı yeniden yaşa.", revealAt });

    const early = await themeFor(e.id, participant);
    expect(JSON.stringify(early)).not.toContain("Zaman Döngüsü");
    expect(JSON.stringify(early)).not.toContain("aynı dakikayı");
    expect(JSON.stringify(await themeFor(e.id, null))).not.toContain("Zaman Döngüsü");
    expect(JSON.stringify(await themeFor(e.id, organizer))).toContain("Zaman Döngüsü");
    expect(JSON.stringify(await themeFor(e.id, participant, new Date(revealAt.getTime() + 1000)))).toContain("Zaman Döngüsü");

    // Aynı kural JSON uç noktasında da geçerli.
    const { GET } = await import("@/app/api/etkinlik/[slug]/tema/route");
    signIn(p);
    const res = await GET(new Request("http://test.local"), { params: Promise.resolve({ slug: e.slug }) });
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(body).not.toContain("Zaman Döngüsü");
    expect(res.headers.get("cache-control")).toContain("no-store");
  });
});

describeDb("KT-12 Ayrılan üyenin yetkileri güncellenir", () => {
  it("takımdan çıkarılan kişi takım sayfasına ve teslim işlemlerine bir sonraki istekte erişemez", async () => {
    const { removeMember, loadTeamWorkspace, addTask } = await import("@/modules/teams/service");
    const { addLinkVersion } = await import("@/modules/games/service");
    const { actorFor } = await import("./fixtures");
    const e = await event({ phases: { COMPETITION: [hoursFromNow(-2), hoursFromNow(24)] } });
    const { actor: organizer } = await member(e.id, "ORGANIZER");
    const a = await member(e.id, "PARTICIPANT");
    const b = await member(e.id, "PARTICIPANT");
    const t = await team(e.id, "Ayrılık Testi", [{ userId: a.user.id }, { userId: b.user.id, category: "DESIGNER" }]);
    await game(e.id, t.id, "DRAFT");

    await expect(loadTeamWorkspace(b.actor, t.id)).resolves.toMatchObject({ isMember: true, canEdit: true });
    await removeMember(organizer, { userId: b.user.id, reason: "Kabul testi: katılımcı ayrıldı" });

    const after = await actorFor(e.id, b.user.id);
    await expect(loadTeamWorkspace(after, t.id)).rejects.toThrow(/Takım bulunamadı/);
    await expect(addTask(after, t.id, { title: "Yeni görev", assigneeId: a.user.id })).rejects.toThrow(/Takım bulunamadı/);
    await expect(addLinkVersion(after, t.id, { linkUrl: "https://example.org/oyun", note: "" })).rejects.toThrow(/Takım bulunamadı/);
    // Kalan üye çalışmaya devam eder.
    await expect(loadTeamWorkspace(a.actor, t.id)).resolves.toMatchObject({ isMember: true, memberIds: [a.user.id] });
  });
});

describeDb("KT-13 Süre sonrası teslim engellenir", () => {
  it("son tarihten sonra sürüm eklenemez; organizatör süreyi uzatırsa uzatılan tarihe kadar eklenebilir", async () => {
    const { addLinkVersion, submissionState } = await import("@/modules/games/service");
    const { extendDeadline } = await import("@/modules/jam/service");
    const prisma = await db();
    const e = await event({ phases: { COMPETITION: [hoursFromNow(-48), hoursFromNow(-1)] } });
    const { actor: organizer } = await member(e.id, "ORGANIZER");
    const p = await member(e.id, "PARTICIPANT");
    const t = await team(e.id, "Geç Kalanlar", [{ userId: p.user.id }]);
    const g = await game(e.id, t.id, "DRAFT");

    expect((await submissionState(e.id)).window.open).toBe(false);
    await expect(addLinkVersion(p.actor, t.id, { linkUrl: "https://example.org/oyun", note: "geç" })).rejects.toThrow();
    expect(await prisma.gameVersion.count({ where: { gameId: g.id } })).toBe(0);

    await extendDeadline(organizer, { deadline: hoursFromNow(2), reason: "Kabul testi: elektrik kesintisi" });
    await expect(addLinkVersion(p.actor, t.id, { linkUrl: "https://example.org/oyun", note: "uzatmada" })).resolves.toBeTruthy();
    expect(await prisma.gameVersion.count({ where: { gameId: g.id } })).toBe(1);
    // Uzatılan süre de geçince yeniden kapanır (sunucu saatiyle).
    expect((await submissionState(e.id, hoursFromNow(3))).window.open).toBe(false);
  });
});
