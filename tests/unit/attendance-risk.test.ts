import { describe, expect, it } from "vitest";
import { attendanceRisk, attendanceRiskMessage, summarizeAttendance } from "@/modules/trainings/rules";

const now = new Date("2027-03-10T12:00:00Z");
const past = (i: number) => ({ id: `p${i}`, endsAt: new Date(now.getTime() - (i + 1) * 3_600_000) });
const future = (i: number) => ({ id: `f${i}`, endsAt: new Date(now.getTime() + (i + 1) * 3_600_000) });

/** Biten oturumlarda verilen durumlarla özet; kalan oturum sayısı ayrıca verilir. */
function scenario(statuses: ("PRESENT" | "LATE" | "EXCUSED" | "ABSENT" | null)[], upcoming: number, threshold = 0.7) {
  const sessions = [...statuses.map((_, i) => past(i)), ...Array.from({ length: upcoming }, (_, i) => future(i))];
  const records = statuses.flatMap((st, i) => (st ? [{ sessionId: `p${i}`, status: st }] : []));
  const summary = summarizeAttendance(sessions, records, threshold, now);
  return { summary, risk: attendanceRisk(summary, upcoming, threshold) };
}

describe("devamsızlık riski", () => {
  it("rahat: oran eşiğin epey üstünde ve pay var", () => {
    const { risk } = scenario(["PRESENT", "PRESENT", "PRESENT", "PRESENT"], 6);
    // 10 oturumda %70 için 7 katılım; 4'ü var, kalan 6'nın 3'ü yeter.
    expect(risk).toEqual({ level: "ok", upcoming: 6, minNeeded: 3 });
  });

  it("eşiğin altında ama yetişebilir: kaç oturum gerektiğini söyler", () => {
    const { risk } = scenario(["PRESENT", "ABSENT", "ABSENT"], 7);
    // 10 oturumda 7 katılım gerekli; 1 var, kalan 7'nin 6'sı gerekli.
    expect(risk).toEqual({ level: "below", upcoming: 7, minNeeded: 6 });
  });

  it("artık ulaşamaz: kalanların hepsine katılsa da yetmez", () => {
    const { risk } = scenario(["ABSENT", "ABSENT", "ABSENT", "PRESENT"], 2);
    // 6 oturumda %70 için 5 (4,2 → 5) katılım; en fazla 1+2 = 3.
    expect(risk).toEqual({ level: "lost", upcoming: 2, minNeeded: null });
  });

  it("sınırda: eşiğe 10 puandan yakın", () => {
    // %75 ≥ %70 ama %80'in altında. 10 oturumda 7 gerekli: 3 var, kalan 6'nın 4'ü gerekli.
    expect(scenario(["PRESENT", "PRESENT", "PRESENT", "ABSENT"], 6).risk).toEqual({ level: "near", upcoming: 6, minNeeded: 4 });
  });

  it("sınırda: oran yüksek ama kalan oturumların hepsine katılması gerekiyor", () => {
    // Şu an %100; 3 oturumda %70 için 3 katılım (2,1 → 3) gerekli: tek kalan oturuma mutlaka gelmeli.
    expect(scenario(["PRESENT", "PRESENT"], 1).risk).toEqual({ level: "near", upcoming: 1, minNeeded: 1 });
  });

  it("eşiğe tam eşitlik geçer; kayan nokta hatası kişiyi düşürmez", () => {
    // 0.7 × 10 = 7.000000000000001: 7 katılım yeterli olmalı.
    const { risk, summary } = scenario(Array(7).fill("PRESENT").concat(["ABSENT", "ABSENT", "ABSENT"]), 0);
    expect(summary.meetsThreshold).toBe(true);
    expect(risk.minNeeded).toBe(0);
    expect(risk.level).not.toBe("below");
  });

  it("mazeretli oturumlar paydadan düşer; geç kalmak katılım sayılır", () => {
    const { summary, risk } = scenario(["EXCUSED", "EXCUSED", "LATE", "ABSENT"], 0);
    expect(summary).toMatchObject({ held: 4, attended: 1, excused: 2, rate: 0.5 });
    expect(risk.level).toBe("lost");
  });

  it("henüz oturum bitmemişse ya da hiç oturum yoksa risk yok", () => {
    expect(scenario([], 5).risk.level).toBe("ok");
    expect(scenario([], 0).risk).toEqual({ level: "ok", upcoming: 0, minNeeded: 0 });
  });

  it("kaydı olmayan bitmiş oturum devamsızlık sayılır", () => {
    const { summary } = scenario([null, "PRESENT"], 0);
    expect(summary.rate).toBe(0.5);
  });
});

describe("devamsızlık mesajı", () => {
  it("katılımcıya ne yapması gerektiğini açıkça söyler", () => {
    const below = scenario(["PRESENT", "ABSENT", "ABSENT"], 7);
    expect(attendanceRiskMessage(below.risk, below.summary, 0.7)).toBe(
      "Devam oranınız %33; gereken %70. Belge alabilmek için kalan 7 oturumun en az 6 tanesine katılmalısınız.",
    );
    const lost = scenario(["ABSENT", "ABSENT", "ABSENT", "PRESENT"], 2);
    expect(attendanceRiskMessage(lost.risk, lost.summary, 0.7)).toMatch(/hepsine katılsanız da eşiğe ulaşılamıyor/);
    // Eğitimler bittiyse "kalan 0 oturum" denmez.
    const done = scenario(["PRESENT", "ABSENT", "ABSENT", "ABSENT"], 0);
    const text = attendanceRiskMessage(done.risk, done.summary, 0.7);
    expect(text).toMatch(/^Eğitimler tamamlandı\./);
    expect(text).not.toContain("Kalan 0");
  });
});
