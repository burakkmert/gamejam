import { describe, expect, it } from "vitest";
import { canRemoveTag, canViewPost, dayRange, uploadSchema } from "@/modules/gallery/rules";

const visitor = { userId: null, isMember: false, canModerate: false };
const member = { userId: "m", isMember: true, canModerate: false };
const author = { userId: "a", isMember: true, canModerate: false };
const organizer = { userId: "o", isMember: true, canModerate: true };

describe("galeri görünürlüğü", () => {
  const post = (visibility: "PUBLIC" | "EVENT", status: "VISIBLE" | "HIDDEN" = "VISIBLE") => ({ visibility, status, authorId: "a" });

  it("herkese açık paylaşımı ziyaretçi de görür", () => {
    expect(canViewPost(post("PUBLIC"), visitor)).toBe(true);
  });

  it("etkinliğe özel paylaşımı yalnızca üyeler görür", () => {
    expect(canViewPost(post("EVENT"), visitor)).toBe(false);
    expect(canViewPost(post("EVENT"), { ...visitor, userId: "x" })).toBe(false);
    expect(canViewPost(post("EVENT"), member)).toBe(true);
  });

  it("gizlenen paylaşımı yalnızca organizatör ve paylaşan görür", () => {
    expect(canViewPost(post("PUBLIC", "HIDDEN"), visitor)).toBe(false);
    expect(canViewPost(post("PUBLIC", "HIDDEN"), member)).toBe(false);
    expect(canViewPost(post("PUBLIC", "HIDDEN"), author)).toBe(true);
    expect(canViewPost(post("PUBLIC", "HIDDEN"), organizer)).toBe(true);
  });
});

describe("etiket kaldırma", () => {
  const tag = { userId: "m", createdById: "x" };
  it("etiketlenen kişi kendi etiketini kaldırabilir", () => {
    expect(canRemoveTag(tag, "a", member)).toBe(true);
  });
  it("ilgisiz kişi kaldıramaz, organizatör ve paylaşan kaldırabilir", () => {
    expect(canRemoveTag(tag, "a", { ...member, userId: "z" })).toBe(false);
    expect(canRemoveTag(tag, "a", visitor)).toBe(false);
    expect(canRemoveTag(tag, "a", author)).toBe(true);
    expect(canRemoveTag(tag, "a", organizer)).toBe(true);
  });
});

describe("filtre ve form", () => {
  it("gün filtresi Türkiye saatine göre aralık üretir", () => {
    expect(dayRange("2026-12-18")).toEqual({ gte: new Date("2026-12-17T21:00:00Z"), lt: new Date("2026-12-18T21:00:00Z") });
    expect(dayRange("dün")).toBeNull();
    expect(dayRange(undefined)).toBeNull();
  });
  it("görünürlük seçimi zorunlu ve sınırlı", () => {
    expect(uploadSchema.safeParse({ visibility: "PUBLIC" }).success).toBe(true);
    expect(uploadSchema.safeParse({ visibility: "HERKES" }).success).toBe(false);
  });
});
