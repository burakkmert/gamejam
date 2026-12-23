import { describe, expect, it } from "vitest";
import { distributeTeams, fits, occupancy, workspaceSchema } from "@/modules/workspaces/rules";

const team = (id: string, size: number, workspaceId: string | null = null) => ({ id, size, workspaceId });

describe("salon doluluğu", () => {
  it("kullanılan, boş yer ve oranı hesaplar", () => {
    expect(occupancy(20, [3, 3, 4])).toEqual({ used: 10, free: 10, ratio: 0.5, over: false });
    expect(occupancy(6, [3, 4])).toMatchObject({ used: 7, free: -1, ratio: 1, over: true });
  });

  it("takımın sığıp sığmadığını söyler", () => {
    expect(fits(10, 7, 3)).toBe(true);
    expect(fits(10, 8, 3)).toBe(false);
  });
});

describe("otomatik dağıtım", () => {
  it("salonları dengeli doldurur; büyük takımlar önce yerleşir", () => {
    const teams = [team("a", 3), team("b", 3), team("c", 4), team("d", 3), team("e", 3)];
    const { placement, unplaced } = distributeTeams(teams, [{ id: "lab1", capacity: 10 }, { id: "lab2", capacity: 10 }], false);
    expect(unplaced).toEqual([]);
    const load = (id: string) => teams.filter((t) => placement.get(t.id) === id).reduce((s, t) => s + t.size, 0);
    expect(load("lab1") + load("lab2")).toBe(16);
    expect(Math.abs(load("lab1") - load("lab2"))).toBeLessThanOrEqual(2);
    expect(placement.get("c")).toBe("lab1"); // en büyük takım ilk ve eşitlikte kimliğe göre ilk salona
  });

  it("hiçbir salona sığmayan takım yerleşemez; takım bölünmez", () => {
    const { placement, unplaced } = distributeTeams([team("big", 5), team("small", 2)], [{ id: "s1", capacity: 4 }, { id: "s2", capacity: 3 }], false);
    expect(unplaced).toEqual(["big"]);
    expect(placement.has("small")).toBe(true);
  });

  it("toplam kapasite yetse bile parçalanma yüzünden sığmayanı bildirir", () => {
    // 3 + 3 boş yer var ama 4 kişilik takım hiçbir salona tek parça sığmaz.
    const { unplaced } = distributeTeams([team("x", 4)], [{ id: "s1", capacity: 3 }, { id: "s2", capacity: 3 }], false);
    expect(unplaced).toEqual(["x"]);
  });

  it("'yerinde kalsın' seçiliyse atanmış takımlar taşınmaz", () => {
    const teams = [team("a", 3, "s2"), team("b", 3), team("c", 3)];
    const { placement } = distributeTeams(teams, [{ id: "s1", capacity: 6 }, { id: "s2", capacity: 6 }], true);
    expect(placement.get("a")).toBe("s2");
    expect(placement.get("b")).toBe("s1");
    // s1'de 3, s2'de 3 boş: eşitlikte kimliğe göre s1.
    expect(placement.get("c")).toBe("s1");
  });

  it("seçilmezse herkes yeniden dağıtılır; artık sığmayan eski atama da yeniden ele alınır", () => {
    const teams = [team("a", 3, "s2"), team("b", 5, "gone")];
    const { placement, unplaced } = distributeTeams(teams, [{ id: "s1", capacity: 5 }, { id: "s2", capacity: 3 }], true);
    // "gone" salonu artık yok: b yeniden yerleşir.
    expect(placement.get("b")).toBe("s1");
    expect(placement.get("a")).toBe("s2");
    expect(unplaced).toEqual([]);
  });

  it("aynı girdi her zaman aynı sonucu verir", () => {
    const teams = [team("t1", 2), team("t2", 2), team("t3", 2), team("t4", 2)];
    const spaces = [{ id: "a", capacity: 4 }, { id: "b", capacity: 4 }];
    const one = [...distributeTeams(teams, spaces, false).placement];
    const two = [...distributeTeams([...teams].reverse(), spaces, false).placement].sort();
    expect(one.sort()).toEqual(two);
  });
});

describe("salon formu", () => {
  it("kapasiteyi sayıya çevirir ve sınırları uygular", () => {
    expect(workspaceSchema.parse({ name: "Lab 3", capacity: "24" })).toEqual({ name: "Lab 3", location: "", capacity: 24, notes: "" });
    expect(workspaceSchema.safeParse({ name: "Lab 3", capacity: "0" }).success).toBe(false);
    expect(workspaceSchema.safeParse({ name: "Lab 3", capacity: "2.5" }).success).toBe(false);
    expect(workspaceSchema.safeParse({ name: "L", capacity: "10" }).success).toBe(false);
  });
});
