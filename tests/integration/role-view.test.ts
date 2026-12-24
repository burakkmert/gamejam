// Rol görünümü ve profil: gerçek veritabanındaki rol atamaları ve rol isteklerinden hesaplanan görünüm;
// öğrenci numarası yalnızca öğrencide değişir.

import { afterAll, expect, it } from "vitest";
import { cleanup, event, member, user } from "./acceptance/fixtures";
import { db, describeDb } from "./helpers";

afterAll(async () => {
  await cleanup();
});

describeDb("rol görünümü (veritabanı)", () => {
  it("her rol kendi panel adını, bölümünü ve ana işini görür", async () => {
    const { roleViewFor } = await import("@/modules/accounts/role-view");
    const ev = await event();
    const cases = [
      ["ORGANIZER", "Organizatör Paneli", "organizer", "Yönetim"],
      ["INSTRUCTOR", "Eğitmen Paneli", "instructor", "Eğitimlerim"],
      ["ASSISTANT_INSTRUCTOR", "Yardımcı Eğitmen Paneli", "instructor", "Eğitimlerim"],
      ["JURY", "Jüri Paneli", "jury", "Değerlendirme"],
    ] as const;
    for (const [role, title, section, job] of cases) {
      const m = await member(ev.id, role);
      const v = await roleViewFor(m.user.id, false);
      expect(v).toMatchObject({ panelTitle: title, sections: [section], isStudent: false, studentNav: false, primary: { label: job } });
    }
    for (const role of ["PARTICIPANT", "APPLICANT"] as const) {
      const m = await member(ev.id, role);
      expect(await roleViewFor(m.user.id, false)).toMatchObject({ panelTitle: "Oyuncu Paneli", isStudent: true, studentNav: true, primary: null });
    }
    const admin = await user({ isSystemAdmin: true });
    expect(await roleViewFor(admin.id, true)).toMatchObject({ panelTitle: "Yönetim Paneli", sections: ["admin"], isStudent: false });
  });

  it("onay bekleyen istekli hesap öğrenci sayılmaz; onaylanınca rolünün bölümü açılır", async () => {
    const { roleViewFor } = await import("@/modules/accounts/role-view");
    const prisma = await db();
    const ev = await event();
    const u = await user();
    const req = await prisma.roleRequest.create({ data: { userId: u.id, eventId: ev.id, role: "JURY" } });
    expect(await roleViewFor(u.id, false)).toMatchObject({ panelTitle: "Ekip Paneli", sections: ["pending"], isStudent: false });

    await prisma.roleRequest.update({ where: { id: req.id }, data: { status: "APPROVED" } });
    await prisma.eventRoleAssignment.create({ data: { eventId: ev.id, userId: u.id, role: "JURY" } });
    expect(await roleViewFor(u.id, false)).toMatchObject({ panelTitle: "Jüri Paneli", sections: ["jury"] });
  });

  it("profil: öğrenci numarası öğrencide güncellenir; görevlide elle gönderilen değer yok sayılır, kayıtlı değer silinmez", async () => {
    const { updateProfile } = await import("@/modules/accounts/profile");
    const { profileSchema } = await import("@/modules/accounts/profile-rules");
    const prisma = await db();
    const ev = await event();
    const suffix = String(Date.now()).slice(-8);

    const student = await member(ev.id, "PARTICIPANT");
    await updateProfile(student.user.id, profileSchema.parse({ name: "Öğrenci Kişi", phone: "", studentNumber: `5${suffix}` }));
    expect((await prisma.user.findUniqueOrThrow({ where: { id: student.user.id } })).studentNumber).toBe(`5${suffix}`);

    const juror = await member(ev.id, "JURY");
    await prisma.user.update({ where: { id: juror.user.id }, data: { studentNumber: `6${suffix}` } });
    // Alan gösterilmediği halde elle gönderilen değer: yok sayılır.
    await updateProfile(juror.user.id, profileSchema.parse({ name: "Jüri Kişi", phone: "", studentNumber: `7${suffix}` }));
    let saved = await prisma.user.findUniqueOrThrow({ where: { id: juror.user.id } });
    expect(saved).toMatchObject({ name: "Jüri Kişi", studentNumber: `6${suffix}` });
    // Boş gönderilse de kayıtlı değer silinmez.
    await updateProfile(juror.user.id, profileSchema.parse({ name: "Jüri Kişi", phone: "", studentNumber: "" }));
    // Alan hiç gönderilmezse (formda yok) de kayıtlı değer kalır.
    await updateProfile(juror.user.id, profileSchema.parse({ name: "Jüri Kişi", phone: "" }));
    saved = await prisma.user.findUniqueOrThrow({ where: { id: juror.user.id } });
    expect(saved.studentNumber).toBe(`6${suffix}`);

    const admin = await user({ isSystemAdmin: true });
    await updateProfile(admin.id, profileSchema.parse({ name: "Yönetici Kişi", phone: "", studentNumber: `8${suffix}` }));
    expect((await prisma.user.findUniqueOrThrow({ where: { id: admin.id } })).studentNumber).toBeNull();
  });
});
