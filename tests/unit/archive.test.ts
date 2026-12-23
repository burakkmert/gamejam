import { describe, expect, it } from "vitest";
import { forbiddenFieldsIn, resolveEventTheme } from "@/modules/archive/rules";
import { ARCHIVE_DETAIL_SELECT, ARCHIVE_LIST_SELECT, ARCHIVE_WINNERS_SELECT } from "@/modules/archive/selects";

describe("arşivde kişisel veri yok", () => {
  it("arşiv sorguları yasak alan seçmez", () => {
    expect(forbiddenFieldsIn(ARCHIVE_LIST_SELECT)).toEqual([]);
    expect(forbiddenFieldsIn(ARCHIVE_DETAIL_SELECT)).toEqual([]);
    expect(forbiddenFieldsIn(ARCHIVE_WINNERS_SELECT)).toEqual([]);
  });

  it("denetim iç içe seçimleri de yakalar", () => {
    expect(forbiddenFieldsIn({ teams: { select: { members: { select: { user: { select: { name: true, email: true } } } } } } })).toEqual([
      "teams.select.members.select.user.select.email",
    ]);
    expect(forbiddenFieldsIn({ name: true, phone: false })).toEqual([]);
  });
});

describe("tema sürümü (kabul testi 20)", () => {
  const themes = [
    { id: "t1", eventId: "eski", version: 1 },
    { id: "t2", eventId: "eski", version: 2 },
    { id: "t3", eventId: "yeni", version: 1 },
  ];

  it("eski etkinlik kendi aktif sürümüyle görünür; yeni taslak ya da yeni etkinliğin teması onu değiştirmez", () => {
    expect(resolveEventTheme({ id: "eski", activeThemeId: "t1" }, themes)?.id).toBe("t1");
  });

  it("başka etkinliğin teması kimlik verilse bile kullanılmaz", () => {
    expect(resolveEventTheme({ id: "eski", activeThemeId: "t3" }, themes)).toBeNull();
  });

  it("aktif tema yoksa varsayılan görünüm kullanılır", () => {
    expect(resolveEventTheme({ id: "eski", activeThemeId: null }, themes)).toBeNull();
  });
});
