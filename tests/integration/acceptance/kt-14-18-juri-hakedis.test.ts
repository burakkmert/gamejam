// Kritik kabul testleri 14–18: jüri puanları, ağırlıklar, hakediş.

import { afterAll, expect, it } from "vitest";
import { db, describeDb } from "../helpers";
import { cleanup, event, game, hoursFromNow, member, team } from "./fixtures";

afterAll(cleanup);

const CRITERIA = [
  { index: 0, input: { name: "Eğlence", description: "", minScore: 1, maxScore: 10, weight: 60 } },
  { index: 1, input: { name: "Tema uyumu", description: "", minScore: 1, maxScore: 10, weight: 40 } },
];

/** Teslim süresi dolmuş, kriterleri tanımlı, bir oyunu iki jüriye atanmış etkinlik. */
async function judgingSetup() {
  const prisma = await db();
  const { saveCriteria } = await import("@/modules/jury/service");
  const e = await event({ phases: { COMPETITION: [hoursFromNow(-48), hoursFromNow(-1)] } });
  const { actor: organizer } = await member(e.id, "ORGANIZER");
  const p = await member(e.id, "PARTICIPANT");
  const t = await team(e.id, "Jüri Testi", [{ userId: p.user.id }]);
  const g = await game(e.id, t.id, "DRAFT", { withVersionBy: p.user.id });
  await saveCriteria(organizer, CRITERIA);
  const criteria = await prisma.juryCriterion.findMany({ where: { eventId: e.id }, orderBy: { order: "asc" } });
  const a = await member(e.id, "JURY");
  const b = await member(e.id, "JURY");
  return { prisma, e, organizer, g, criteria, a, b };
}

const scoresOf = (criteria: { id: string }[], values: string[]) => (id: string) => values[criteria.findIndex((c) => c.id === id)] ?? null;

describeDb("KT-14 Başka jürinin puanı değiştirilemez", () => {
  it("atanmamış jüri oyunu göremez; her jüri yalnızca kendi kaydını yazar; onaylı puan veritabanında da kilitlidir", async () => {
    const { saveEvaluation, loadEvaluation, setJuryAssignments } = await import("@/modules/jury/service");
    const { prisma, e, organizer, g, criteria, a, b } = await judgingSetup();
    await setJuryAssignments(organizer, a.user.id, [g.id]);

    // B atanmadığı oyunu açamaz ve puanlayamaz.
    await expect(loadEvaluation(b.actor, g.id)).rejects.toThrow(/Oyun bulunamadı/);
    await expect(saveEvaluation(b.actor, g.id, { read: scoresOf(criteria, ["1", "1"]), comment: "", mode: "draft" })).rejects.toThrow(/Oyun bulunamadı/);

    await saveEvaluation(a.actor, g.id, { read: scoresOf(criteria, ["9", "8"]), comment: "Çok eğlenceli, tema güçlü işlenmiş.", mode: "submit" });
    const evA = await prisma.juryEvaluation.findUniqueOrThrow({ where: { gameId_juryUserId: { gameId: g.id, juryUserId: a.user.id } }, include: { scores: true } });

    // B de atanınca kendi kaydını yazar; A'nın puanları değişmez.
    await setJuryAssignments(organizer, b.user.id, [g.id]);
    await saveEvaluation(b.actor, g.id, { read: scoresOf(criteria, ["2", "3"]), comment: "Kontroller zor.", mode: "draft" });
    const evA2 = await prisma.juryEvaluation.findUniqueOrThrow({ where: { id: evA.id }, include: { scores: true } });
    expect(evA2.scores.map((s) => s.score).sort()).toEqual(evA.scores.map((s) => s.score).sort());
    expect(await prisma.juryEvaluation.count({ where: { gameId: g.id } })).toBe(2);

    // A onayladıktan sonra kendisi de değiştiremez; doğrudan SQL de veritabanı tetikleyicisine takılır.
    await expect(saveEvaluation(a.actor, g.id, { read: scoresOf(criteria, ["1", "1"]), comment: "Fikrimi değiştirdim.", mode: "submit" })).rejects.toThrow(/onayladınız/);
    await expect(prisma.juryScore.updateMany({ where: { evaluationId: evA.id }, data: { score: 1 } })).rejects.toThrow();
    await expect(prisma.juryEvaluation.delete({ where: { id: evA.id } })).rejects.toThrow();
    void e;
  });
});

describeDb("KT-15 Hatalı ağırlıklar reddedilir", () => {
  it("ağırlık toplamı 100 olmayan ya da aralık dışı kriter kümesi reddedilir; mevcut kriterler değişmez", async () => {
    const { saveCriteria } = await import("@/modules/jury/service");
    const { prisma, e, organizer } = await judgingSetup();

    await expect(
      saveCriteria(organizer, [
        { index: 0, input: { name: "Eğlence", description: "", minScore: 1, maxScore: 10, weight: 70 } },
        { index: 1, input: { name: "Tema", description: "", minScore: 1, maxScore: 10, weight: 40 } },
      ]),
    ).rejects.toThrow(/toplamı 100 olmalı; şu an 110/);
    await expect(saveCriteria(organizer, [{ index: 0, input: { name: "Tek", description: "", minScore: 5, maxScore: 3, weight: 100 } }])).rejects.toThrow();
    await expect(saveCriteria(organizer, [{ index: 0, input: { name: "Tek", description: "", minScore: 1, maxScore: 10, weight: 0 } }])).rejects.toThrow();

    const kept = await prisma.juryCriterion.findMany({ where: { eventId: e.id }, orderBy: { order: "asc" } });
    expect(kept.map((c) => [c.name, c.weight])).toEqual([
      ["Eğlence", 60],
      ["Tema uyumu", 40],
    ]);
  });

  it("onaylanmış değerlendirme varken kriterler değiştirilemez", async () => {
    const { saveCriteria, saveEvaluation, setJuryAssignments } = await import("@/modules/jury/service");
    const { organizer, g, criteria, a } = await judgingSetup();
    await setJuryAssignments(organizer, a.user.id, [g.id]);
    await saveEvaluation(a.actor, g.id, { read: scoresOf(criteria, ["7", "7"]), comment: "Dengeli ve temiz bir oyun.", mode: "submit" });
    await expect(saveCriteria(organizer, CRITERIA)).rejects.toThrow(/Onaylanmış değerlendirme var/);
  });
});

/** Bitmiş, eğitmen atanmış ve tarifesi tanımlı bir eğitim oturumu. */
async function payoutSetup() {
  const prisma = await db();
  const { addRateCard } = await import("@/modules/payouts/service");
  const e = await event();
  const { actor: organizer } = await member(e.id, "ORGANIZER");
  const instructor = await member(e.id, "INSTRUCTOR");
  const otherInstructor = await member(e.id, "INSTRUCTOR");
  const session = await prisma.trainingSession.create({
    data: { eventId: e.id, title: "Hakediş oturumu", startsAt: hoursFromNow(-5), endsAt: hoursFromNow(-3), plannedMinutes: 120 },
  });
  await prisma.trainingStaff.create({ data: { sessionId: session.id, userId: instructor.user.id, role: "INSTRUCTOR" } });
  await addRateCard(organizer, { role: "INSTRUCTOR", userId: "", sessionId: "", hourlyRate: 500, note: "Genel tarife" });
  return { prisma, e, organizer, instructor, otherInstructor, session };
}

describeDb("KT-16 Onaylı hakediş korunur", () => {
  it("onaydan sonra tarife ya da süre değişse de onaylı tutar değişmez; iki kez onaylanamaz", async () => {
    const { recordActualMinutes, approveSessionPayouts, addRateCard } = await import("@/modules/payouts/service");
    const { prisma, organizer, instructor, session } = await payoutSetup();
    await recordActualMinutes(organizer, session.id, 90);
    expect(await approveSessionPayouts(organizer, session.id)).toBe(1);
    const approved = await prisma.payout.findFirstOrThrow({ where: { sessionId: session.id, userId: instructor.user.id } });
    expect(Number(approved.amount)).toBe(750); // 90 dk × 500 ₺/saat

    await addRateCard(organizer, { role: "INSTRUCTOR", userId: "", sessionId: "", hourlyRate: 900, note: "Zam" });
    await expect(recordActualMinutes(organizer, session.id, 120)).rejects.toThrow(/onaylandı/);
    await expect(approveSessionPayouts(organizer, session.id)).rejects.toThrow(/Onay bekleyen hakediş yok/);
    await expect(prisma.payout.update({ where: { id: approved.id }, data: { amount: 99999 } })).rejects.toThrow(/değiştirilemez/);
    await expect(prisma.payout.delete({ where: { id: approved.id } })).rejects.toThrow(/silinemez/);
    expect(Number((await prisma.payout.findUniqueOrThrow({ where: { id: approved.id } })).amount)).toBe(750);
  });
});

describeDb("KT-17 Süre düzeltmesi denetlenir", () => {
  it("onaylı hakedişte düzeltme ayrı kayıt olarak eklenir, işlem kaydına yazılır ve değiştirilemez", async () => {
    const { recordActualMinutes, approveSessionPayouts, addAdjustment, getPayoutFor } = await import("@/modules/payouts/service");
    const { prisma, e, organizer, instructor, session } = await payoutSetup();
    await recordActualMinutes(organizer, session.id, 120);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { eventId: e.id, action: "payout.actual_recorded" } });
    expect(log.after).toMatchObject({ actualMinutes: 120, planned: 120 });
    await approveSessionPayouts(organizer, session.id);
    const payout = await prisma.payout.findFirstOrThrow({ where: { sessionId: session.id } });

    await addAdjustment(organizer, payout.id, { amountDelta: -125, reason: "Oturum 15 dakika erken bitti" });
    const adj = await prisma.payoutAdjustment.findFirstOrThrow({ where: { payoutId: payout.id } });
    expect(await prisma.auditLog.count({ where: { eventId: e.id, action: "payout.adjusted", entityId: adj.id } })).toBe(1);
    const view = await getPayoutFor(instructor.actor, payout.id);
    expect(view).toMatchObject({ amount: 1000, total: 875 });
    // Düzeltme kaydı da sonradan değiştirilemez ya da silinemez.
    await expect(prisma.payoutAdjustment.update({ where: { id: adj.id }, data: { amountDelta: 0 } })).rejects.toThrow();
    await expect(prisma.payoutAdjustment.delete({ where: { id: adj.id } })).rejects.toThrow();
  });
});

describeDb("KT-18 Başka kişinin ücreti okunamaz", () => {
  it("eğitmen yalnızca kendi hakedişini görür; başkasınınki 404 döner ve listede hiç yer almaz", async () => {
    const { recordActualMinutes, getPayoutFor, listPayouts } = await import("@/modules/payouts/service");
    const { NotFoundError, ForbiddenError } = await import("@/lib/errors");
    const { organizer, instructor, otherInstructor, session } = await payoutSetup();
    await recordActualMinutes(organizer, session.id, 60);
    const payout = (await listPayouts(organizer)).find((p) => p.userId === instructor.user.id)!;

    await expect(getPayoutFor(instructor.actor, payout.id)).resolves.toMatchObject({ minutes: 60 });
    const denied = await getPayoutFor(otherInstructor.actor, payout.id).catch((e: unknown) => e);
    expect(denied instanceof NotFoundError || denied instanceof ForbiddenError).toBe(true);
    expect(await listPayouts(otherInstructor.actor)).toEqual([]);
    expect((await listPayouts(instructor.actor)).map((p) => p.userId)).toEqual([instructor.user.id]);

    // Başka etkinliğin organizatörü de göremez.
    const other = await event();
    const { actor: foreign } = await member(other.id, "ORGANIZER");
    await expect(getPayoutFor(foreign, payout.id)).rejects.toThrow(/Hakediş bulunamadı/);
  });
});
