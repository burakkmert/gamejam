import { describe, expect, it } from "vitest";
import {
  areResultsVisible,
  canModifyEvaluation,
  rankGames,
  readCriteriaForm,
  validateCriteria,
  validateScores,
  voteEligibility,
  weightedScore,
  type Criterion,
} from "@/modules/jury/rules";

const criteria: Criterion[] = [
  { id: "fun", name: "Eğlence", description: "", minScore: 1, maxScore: 10, weight: 50 },
  { id: "theme", name: "Tema", description: "", minScore: 1, maxScore: 10, weight: 30 },
  { id: "tech", name: "Teknik", description: "", minScore: 0, maxScore: 5, weight: 20 },
];

const formOf = (rows: Record<string, string>) => (name: string) => rows[name] ?? null;

describe("kriterler (kabul testi 15)", () => {
  it("ağırlık toplamı 100 olan kümeyi kabul eder", () => {
    const rows = readCriteriaForm(
      formOf({ name_0: "Eğlence", min_0: "1", max_0: "10", weight_0: "60", name_1: "Tema", min_1: "1", max_1: "10", weight_1: "40" }),
    );
    expect(rows).toHaveLength(2);
    expect(validateCriteria(rows)).toEqual({ errors: {}, formError: null });
  });

  it("ağırlık toplamı 100 değilse reddeder", () => {
    const rows = readCriteriaForm(formOf({ name_0: "Eğlence", min_0: "1", max_0: "10", weight_0: "60", name_2: "Tema", min_2: "1", max_2: "10", weight_2: "30" }));
    expect(validateCriteria(rows).formError).toBe("Ağırlıkların toplamı 100 olmalı; şu an 90.");
  });

  it("hatalı aralığı, ondalık ağırlığı ve aynı adı alan alan gösterir", () => {
    const rows = readCriteriaForm(
      formOf({
        name_0: "Eğlence",
        min_0: "10",
        max_0: "5",
        weight_0: "50.5",
        name_1: "eğlence",
        min_1: "1",
        max_1: "10",
        weight_1: "49.5",
      }),
    );
    const { errors } = validateCriteria(rows);
    expect(Object.keys(errors).sort()).toEqual(["max_0", "name_1", "weight_0", "weight_1"]);
  });

  it("boş form reddedilir", () => {
    expect(validateCriteria([]).formError).toBe("En az bir kriter girin.");
  });
});

describe("puan doğrulama (kabul testi 15)", () => {
  const read = (values: Record<string, string>) => (id: string) => values[id] ?? null;

  it("aralık dışındaki ve tam sayı olmayan puanı reddeder", () => {
    const { errors } = validateScores(criteria, read({ fun: "11", theme: "0", tech: "2.5" }), "draft");
    expect(errors).toEqual({
      score_fun: ["Puan 1–10 arasında olmalı."],
      score_theme: ["Puan 1–10 arasında olmalı."],
      score_tech: ["Puan tam sayı olmalı."],
    });
  });

  it("taslakta boş kriter olabilir, onayda olamaz", () => {
    expect(validateScores(criteria, read({ fun: "7" }), "draft")).toEqual({ scores: [{ criterionId: "fun", score: 7 }], errors: {} });
    expect(Object.keys(validateScores(criteria, read({ fun: "7" }), "submit").errors)).toEqual(["score_theme", "score_tech"]);
  });

  it("sınır değerler kabul edilir", () => {
    expect(validateScores(criteria, read({ fun: "1", theme: "10", tech: "0" }), "submit").errors).toEqual({});
  });
});

describe("onaylanan puan değişmez (kabul testi 14)", () => {
  it("yalnızca taslak ya da hiç başlanmamış değerlendirme değiştirilebilir", () => {
    expect(canModifyEvaluation(null)).toBe(true);
    expect(canModifyEvaluation("DRAFT")).toBe(true);
    expect(canModifyEvaluation("SUBMITTED")).toBe(false);
  });
});

describe("nihai puan ve sıralama", () => {
  const all = (fun: number, theme: number, tech: number) => [
    { criterionId: "fun", score: fun },
    { criterionId: "theme", score: theme },
    { criterionId: "tech", score: tech },
  ];

  it("kriterler 0–100'e ölçeklenip ağırlıklı ortalaması alınır", () => {
    expect(weightedScore(criteria, all(10, 10, 5))).toBe(100);
    expect(weightedScore(criteria, all(1, 1, 0))).toBe(0);
    // Eğlence 50 puanlık yarı yol (5.5 → 50), tema tam (30), teknik 0
    expect(weightedScore(criteria, [{ criterionId: "theme", score: 10 }])).toBe(30);
  });

  it("jüriler arasında ortalama alır ve sıralar", () => {
    const ranking = rankGames(
      criteria,
      [
        { gameId: "a", title: "A", teamName: "T1", submittedAt: new Date(1), evaluations: [{ scores: all(10, 10, 5) }, { scores: all(1, 1, 0) }] },
        { gameId: "b", title: "B", teamName: "T2", submittedAt: new Date(2), evaluations: [{ scores: all(10, 10, 5) }] },
        { gameId: "c", title: "C", teamName: "T3", submittedAt: new Date(3), evaluations: [] },
      ],
      null,
    );
    expect(ranking.map((r) => [r.gameId, r.score, r.rank])).toEqual([
      ["b", 100, 1],
      ["a", 50, 2],
    ]);
  });

  it("eşitlikte önce seçilen kriter, sonra erken teslim öne geçer", () => {
    // İki oyun da 50 puan: X eğlencede yüksek, Y temada yüksek.
    const x = { gameId: "x", title: "X", teamName: "T1", submittedAt: new Date(5), evaluations: [{ scores: [{ criterionId: "fun", score: 10 }] }] };
    const y = {
      gameId: "y",
      title: "Y",
      teamName: "T2",
      submittedAt: new Date(1),
      evaluations: [{ scores: [{ criterionId: "theme", score: 10 }, { criterionId: "tech", score: 5 }] }],
    };
    expect(rankGames(criteria, [x, y], "fun")[0].gameId).toBe("x");
    expect(rankGames(criteria, [x, y], "theme")[0].gameId).toBe("y");
    expect(rankGames(criteria, [x, y], null)[0].gameId).toBe("y"); // erken teslim
  });
});

describe("sonuçların gizliliği", () => {
  const at = new Date("2027-03-25T12:00:00Z");
  it("açıklanma zamanından önce gizli, organizatör önizler", () => {
    expect(areResultsVisible(at, new Date("2027-03-25T11:59:59Z"), false)).toBe(false);
    expect(areResultsVisible(at, new Date("2027-03-25T11:59:59Z"), true)).toBe(true);
    expect(areResultsVisible(at, at, false)).toBe(true);
    expect(areResultsVisible(null, new Date(), false)).toBe(false);
  });
});

describe("halkın favorisi (kabul testi 24)", () => {
  const base = {
    loggedIn: true,
    gamePublished: true,
    voterTeamId: "t1",
    gameTeamId: "t2",
    alreadyVoted: false,
    resultsAt: new Date("2027-03-25T12:00:00Z"),
    now: new Date("2027-03-24T12:00:00Z"),
  };

  it("giriş yapmış, başka takımın oyununa ilk kez oy veren kabul edilir", () => {
    expect(voteEligibility(base)).toEqual({ ok: true });
    expect(voteEligibility({ ...base, voterTeamId: null }).ok).toBe(true);
  });

  it("giriş yapmamış, kendi takımına ya da ikinci kez oy veren reddedilir", () => {
    expect(voteEligibility({ ...base, loggedIn: false })).toMatchObject({ ok: false });
    expect(voteEligibility({ ...base, voterTeamId: "t2" })).toEqual({ ok: false, message: "Kendi takımınızın oyununa oy veremezsiniz." });
    expect(voteEligibility({ ...base, alreadyVoted: true })).toMatchObject({ ok: false });
  });

  it("yayınlanmamış oyuna ve sonuçlar açıklandıktan sonra oy verilemez", () => {
    expect(voteEligibility({ ...base, gamePublished: false })).toMatchObject({ ok: false });
    expect(voteEligibility({ ...base, now: base.resultsAt })).toMatchObject({ ok: false, message: "Oylama sona erdi." });
  });
});
