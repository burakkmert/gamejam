import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { renderPermissionMatrix } from "@/lib/authz/matrix";
import {
  authorize,
  authorizeResource,
  authorizeSystem,
  can,
  EVENT_PERMISSIONS,
  READ_ONLY_PERMISSIONS,
  ROLE_PERMISSIONS,
  type EventActor,
} from "@/lib/authz/permissions";

function actor(overrides: Partial<EventActor> = {}): EventActor {
  return {
    userId: "u1",
    isSystemAdmin: false,
    eventId: "e1",
    eventStatus: "PUBLISHED",
    roles: [],
    ...overrides,
  };
}

describe("rol izinleri", () => {
  it("katılımcı organizatör işlemlerini yapamaz", () => {
    const participant = actor({ roles: ["PARTICIPANT"] });
    expect(can(participant, "submissions.submit")).toBe(true);
    expect(can(participant, "applications.view")).toBe(false);
    expect(can(participant, "event.edit")).toBe(false);
    expect(() => authorize(participant, "applications.review")).toThrow(ForbiddenError);
  });

  it("organizatör jüri puanı veremez ve katılımcı adına teslim yapamaz", () => {
    const organizer = actor({ roles: ["ORGANIZER"] });
    expect(can(organizer, "event.edit")).toBe(true);
    expect(can(organizer, "jury.evaluate")).toBe(false);
    expect(can(organizer, "submissions.submit")).toBe(false);
  });

  it("eğitmen yalnızca kendi hakedişini görebilir, ödeme yönetemez", () => {
    const instructor = actor({ roles: ["INSTRUCTOR"] });
    expect(can(instructor, "payouts.view.own")).toBe(true);
    expect(can(instructor, "payouts.manage")).toBe(false);
  });

  it("aynı kişinin birden fazla rolü varsa izinleri birleşir", () => {
    const both = actor({ roles: ["INSTRUCTOR", "JURY"] });
    expect(can(both, "attendance.take")).toBe(true);
    expect(can(both, "jury.evaluate")).toBe(true);
    expect(can(both, "event.edit")).toBe(false);
  });

  it("etkinlikte rolü olmayan kişinin hiçbir izni yoktur", () => {
    const stranger = actor({ roles: [] });
    for (const permission of Object.keys(EVENT_PERMISSIONS) as (keyof typeof EVENT_PERMISSIONS)[]) {
      expect(can(stranger, permission)).toBe(false);
    }
  });

  it("sistem yöneticisi her etkinlik iznine sahiptir", () => {
    const admin = actor({ isSystemAdmin: true });
    expect(can(admin, "event.edit")).toBe(true);
    expect(can(admin, "jury.manage")).toBe(true);
  });

  it("her rolün izinleri tanımlı izin listesinden gelir", () => {
    for (const permissions of Object.values(ROLE_PERMISSIONS)) {
      for (const p of permissions) expect(EVENT_PERMISSIONS).toHaveProperty(p);
    }
  });
});

describe("arşivlenmiş etkinlik", () => {
  it("yalnızca okuma izinleri çalışır", () => {
    const organizer = actor({ roles: ["ORGANIZER"], eventStatus: "ARCHIVED" });
    expect(can(organizer, "applications.view")).toBe(true);
    expect(can(organizer, "reports.view")).toBe(true);
    expect(can(organizer, "applications.review")).toBe(false);
    expect(can(organizer, "event.edit")).toBe(false);
  });

  it("okuma izinleri listesinde yazma izni bulunmaz", () => {
    for (const p of READ_ONLY_PERMISSIONS) {
      expect(p).toMatch(/\.view(\.own)?$/);
    }
  });
});

describe("kaynak sahipliği", () => {
  const rule = { ownPermission: "payouts.view.own", anyPermission: "payouts.manage" } as const;

  it("eğitmen kendi hakedişini görebilir", () => {
    const instructor = actor({ userId: "egitmen1", roles: ["INSTRUCTOR"] });
    expect(() => authorizeResource(instructor, { ownerIds: ["egitmen1"] }, rule)).not.toThrow();
  });

  it("başka eğitmenin hakedişine erişim 404 döner (kaydın varlığı sızmaz)", () => {
    const instructor = actor({ userId: "egitmen1", roles: ["INSTRUCTOR"] });
    expect(() => authorizeResource(instructor, { ownerIds: ["egitmen2"] }, rule)).toThrow(NotFoundError);
  });

  it("organizatör herkesin hakedişini görebilir", () => {
    const organizer = actor({ userId: "org1", roles: ["ORGANIZER"] });
    expect(() => authorizeResource(organizer, { ownerIds: ["egitmen2"] }, rule)).not.toThrow();
  });

  it("takım teslimini yalnızca o takımın üyeleri yapabilir", () => {
    const member = actor({ userId: "k1", roles: ["PARTICIPANT"] });
    const other = actor({ userId: "k9", roles: ["PARTICIPANT"] });
    const team = { ownerIds: ["k1", "k2", "k3"] };
    expect(() => authorizeResource(member, team, { ownPermission: "submissions.submit" })).not.toThrow();
    expect(() => authorizeResource(other, team, { ownPermission: "submissions.submit" })).toThrow(NotFoundError);
  });
});

describe("sistem izinleri", () => {
  it("yalnızca sistem yöneticisi kullanıcı yönetebilir", () => {
    expect(() => authorizeSystem({ userId: "a", isSystemAdmin: true }, "system.users.manage")).not.toThrow();
    expect(() => authorizeSystem({ userId: "b", isSystemAdmin: false }, "system.users.manage")).toThrow(
      ForbiddenError,
    );
  });
});

describe("yetki matrisi belgesi", () => {
  it("docs/permission-matrix.md koddaki tanımlarla aynıdır", () => {
    const onDisk = readFileSync("docs/permission-matrix.md", "utf8");
    expect(onDisk, "Belge eski. `npm run docs:permissions` çalıştırın.").toBe(renderPermissionMatrix());
  });
});
