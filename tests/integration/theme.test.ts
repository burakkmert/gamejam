// Etkinlik teması: ziyaretçi yayınlanmış sürümü görür, taslak sürüm yalnızca ön izlemede çıkar.
// Arşivlenen etkinlik kendi sürümüyle kalır.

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

async function setup(status: "PUBLISHED" | "ARCHIVED" = "PUBLISHED") {
  const prisma = await db();
  const tag = randomUUID().slice(0, 8);
  const organizer = await createUser();
  users.push(organizer.id);
  const event = await prisma.event.create({ data: { slug: `tema-${tag}`, name: `Tema Testi ${tag}`, year: 2027, status: "PUBLISHED" } });
  events.push(event.id);
  const actor = { userId: organizer.id, isSystemAdmin: false, eventId: event.id, eventStatus: "PUBLISHED" as const, roles: ["ORGANIZER" as const] };
  const { saveTheme } = await import("@/modules/events/service");
  await saveTheme(actor, { primaryColor: "#1D4ED8", secondaryColor: "#FDE68A", fontFamily: "Fraunces", homeLayout: ["hero"], publish: true });
  if (status === "ARCHIVED") await prisma.event.update({ where: { id: event.id }, data: { status: "ARCHIVED", archivedAt: new Date() } });
  return { prisma, actor, saveTheme, load: async (preview = false) => {
    const { loadEventTheme } = await import("@/modules/events/theme-loader");
    return loadEventTheme((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })), preview);
  } };
}

describeDb("etkinlik teması sürümü", () => {
  it("taslak sürüm ziyaretçiye gösterilmez, ön izlemede gösterilir", async () => {
    const { actor, saveTheme, load } = await setup();
    await saveTheme(actor, { primaryColor: "#B91C1C", secondaryColor: "#FFFFFF", fontFamily: "Oswald", homeLayout: ["hero"], publish: false });
    expect((await load())?.version).toBe(1);
    expect((await load())?.primaryColor).toBe("#1D4ED8");
    expect((await load(true))?.version).toBe(2);
  });

  it("yayınlanan yeni sürüm ziyaretçiye geçer", async () => {
    const { actor, saveTheme, load } = await setup();
    await saveTheme(actor, { primaryColor: "#B91C1C", secondaryColor: "#FFFFFF", fontFamily: "Oswald", homeLayout: ["hero"], publish: true });
    expect((await load())?.version).toBe(2);
    expect((await load())?.fontFamily).toBe("Oswald");
  });

  it("arşivlenen etkinlik kendi aktif sürümüyle kalır", async () => {
    const { prisma, actor, load } = await setup("ARCHIVED");
    // Arşivden sonra veritabanına doğrudan eklenen taslak sürüm görünümü değiştirmez.
    await prisma.eventTheme.create({
      data: { eventId: actor.eventId, version: 2, primaryColor: "#000000", secondaryColor: "#FFFFFF", fontFamily: "Mono", homeLayout: [] },
    });
    const theme = await load();
    expect(theme?.version).toBe(1);
    expect(theme?.primaryColor).toBe("#1D4ED8");
  });

});
