import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { cleanupUsers, createUser, db, describeDb } from "./helpers";

const users: string[] = [];
const events: string[] = [];

afterAll(async () => {
  const prisma = await db();
  await prisma.event.deleteMany({ where: { id: { in: events } } });
  await cleanupUsers(users);
});

async function setup() {
  const prisma = await db();
  const { DEFAULT_SCORING_CONFIG } = await import("@/modules/applications/scoring/types");
  const tag = randomUUID().slice(0, 8);
  const organizer = await createUser();
  users.push(organizer.id);
  const event = await prisma.event.create({
    data: {
      slug: `salon-${tag}`,
      name: `Salon Testi ${tag}`,
      year: 2027,
      status: "PUBLISHED",
      settings: { create: { allowedEmailDomain: "ogr.gamejam.local", scoringWeights: DEFAULT_SCORING_CONFIG.weights } },
    },
  });
  events.push(event.id);
  const actor = { userId: organizer.id, isSystemAdmin: false, eventId: event.id, eventStatus: "PUBLISHED" as const, roles: ["ORGANIZER" as const] };
  const team = async (name: string, size: number) => {
    const t = await prisma.team.create({ data: { eventId: event.id, name } });
    for (let i = 0; i < size; i++) {
      const u = await createUser();
      users.push(u.id);
      await prisma.teamMember.create({ data: { teamId: t.id, eventId: event.id, userId: u.id, category: i === 0 ? "DESIGNER" : "PROGRAMMER" } });
    }
    return t;
  };
  return { prisma, event, actor, team };
}

describeDb("çalışma alanları (veritabanı)", () => {
  it("kapasiteyi aşan atamayı reddeder, sığanı kabul eder ve işlem kaydı tutar", async () => {
    const spaces = await import("@/modules/workspaces/service");
    const { prisma, event, actor, team } = await setup();
    await spaces.addWorkspace(actor, { name: "Lab 1", location: "B blok", capacity: 6, notes: "" });
    const lab = await prisma.workspace.findFirstOrThrow({ where: { eventId: event.id, name: "Lab 1" } });
    const a = await team("Alfa", 3);
    const b = await team("Beta", 3);
    const c = await team("Gama", 2);

    await spaces.assignTeam(actor, a.id, lab.id);
    await spaces.assignTeam(actor, b.id, lab.id);
    await expect(spaces.assignTeam(actor, c.id, lab.id)).rejects.toThrow(/0 kişilik yer kaldı/);

    const listed = await spaces.listWorkspaces(event.id);
    expect(listed.spaces[0]).toMatchObject({ used: 6, free: 0, capacity: 6 });
    expect(listed.unassigned.map((t) => t.name)).toEqual(["Gama"]);
    expect(await prisma.auditLog.count({ where: { eventId: event.id, action: "workspace.team_assigned" } })).toBe(2);
  });

  it("kapasite salondaki kişi sayısının altına indirilemez; aynı ad iki kez kullanılamaz", async () => {
    const spaces = await import("@/modules/workspaces/service");
    const { prisma, event, actor, team } = await setup();
    await spaces.addWorkspace(actor, { name: "Lab 2", location: "", capacity: 8, notes: "" });
    const lab = await prisma.workspace.findFirstOrThrow({ where: { eventId: event.id } });
    await spaces.assignTeam(actor, (await team("Delta", 4)).id, lab.id);

    await expect(spaces.updateWorkspace(actor, lab.id, { name: "Lab 2", location: "", capacity: 3, notes: "" })).rejects.toThrow(/4 kişi var/);
    await spaces.updateWorkspace(actor, lab.id, { name: "Lab 2", location: "", capacity: 4, notes: "" });
    await expect(spaces.addWorkspace(actor, { name: "Lab 2", location: "", capacity: 5, notes: "" })).rejects.toThrow(/zaten var/);
  });

  it("otomatik dağıtım dengeli yerleştirir; salon silinince takımlar atanmamış kalır", async () => {
    const spaces = await import("@/modules/workspaces/service");
    const { prisma, event, actor, team } = await setup();
    await spaces.addWorkspace(actor, { name: "A Salonu", location: "", capacity: 7, notes: "" });
    await spaces.addWorkspace(actor, { name: "B Salonu", location: "", capacity: 7, notes: "" });
    for (const [n, size] of [["T1", 3], ["T2", 3], ["T3", 3], ["T4", 3], ["T5", 4]] as const) await team(n, size);

    const r = await spaces.autoDistribute(actor, false);
    // 16 kişi, 14 kapasite: en az bir takım dışarıda kalır.
    expect(r.placed + r.unplaced).toBe(5);
    expect(r.unplaced).toBeGreaterThanOrEqual(1);
    const listed = await spaces.listWorkspaces(event.id);
    for (const s of listed.spaces) expect(s.used).toBeLessThanOrEqual(s.capacity);

    const first = listed.spaces[0]!;
    await spaces.removeWorkspace(actor, first.id);
    const after = await prisma.team.count({ where: { eventId: event.id, workspaceId: null } });
    expect(after).toBe(r.unplaced + first.teams.length);
  });

  it("takım sayfası salon bilgisini okur", async () => {
    const spaces = await import("@/modules/workspaces/service");
    const { prisma, event, actor, team } = await setup();
    await spaces.addWorkspace(actor, { name: "Lab 5", location: "C blok", capacity: 10, notes: "Prizler duvar kenarında" });
    const lab = await prisma.workspace.findFirstOrThrow({ where: { eventId: event.id } });
    const t = await team("Epsilon", 2);
    expect(await spaces.teamWorkspace(t.id)).toBeNull();
    await spaces.assignTeam(actor, t.id, lab.id);
    expect(await spaces.teamWorkspace(t.id)).toEqual({ name: "Lab 5", location: "C blok", notes: "Prizler duvar kenarında" });
  });
});
