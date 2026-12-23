import { describe, expect, it } from "vitest";
import {
  canViewInputsOf,
  completion,
  creativeTypesSchema,
  DEFAULT_CREATIVE_TYPES,
  inputName,
  isEditableUntil,
  validateCreativeInputs,
} from "@/modules/creative/rules";

const types = [
  { id: "k", kind: "CONCEPT" as const, label: "Kavram", count: 2 },
  { id: "r", kind: "COLOR" as const, label: "Renk", count: 2 },
  { id: "c", kind: "SENTENCE" as const, label: "Cümle", count: 1 },
];
const reader = (values: Record<string, string>) => (name: string) => values[name] ?? null;

describe("yaratıcı girdi türleri", () => {
  it("varsayılan: iki kavram, iki renk, bir cümle", () => {
    expect(DEFAULT_CREATIVE_TYPES.map((t) => [t.kind, t.count])).toEqual([
      ["CONCEPT", 2],
      ["COLOR", 2],
      ["SENTENCE", 1],
    ]);
  });

  it("ayar formu: sayılar 0–5, en az bir girdi, tarih isteğe bağlı", () => {
    expect(creativeTypesSchema.safeParse({ concept: "2", color: "2", sentence: "1", deadline: "" }).data?.deadline).toBeNull();
    expect(creativeTypesSchema.safeParse({ concept: "0", color: "0", sentence: "0" }).success).toBe(false);
    expect(creativeTypesSchema.safeParse({ concept: "6", color: "0", sentence: "0" }).success).toBe(false);
    expect(creativeTypesSchema.safeParse({ concept: "1", color: "0", sentence: "0", deadline: "yarın" }).success).toBe(false);
  });
});

describe("girdi doğrulama", () => {
  it("dolu alanları kaydeder, boşları atlar, rengi büyük harfe çevirir", () => {
    const { values, errors } = validateCreativeInputs(
      types,
      reader({ [inputName("k", 1)]: " yerçekimi ", [inputName("r", 2)]: "#ff8800" }),
    );
    expect(errors).toEqual({});
    expect(values).toEqual([
      { typeId: "k", position: 1, value: "yerçekimi" },
      { typeId: "r", position: 2, value: "#FF8800" },
    ]);
  });

  it("geçersiz renk ve uzun girdileri alan alan reddeder", () => {
    const { errors } = validateCreativeInputs(
      types,
      reader({
        [inputName("r", 1)]: "turuncu",
        [inputName("k", 2)]: "x".repeat(41),
        [inputName("c", 1)]: "y".repeat(201),
      }),
    );
    expect(Object.keys(errors).sort()).toEqual([inputName("c", 1), inputName("k", 2), inputName("r", 1)].sort());
  });

  it("#RGB kısa biçimi ve # olmadan yazılan renk kabul edilmez", () => {
    expect(validateCreativeInputs(types, reader({ [inputName("r", 1)]: "#F80" })).values).toEqual([]);
    expect(validateCreativeInputs(types, reader({ [inputName("r", 1)]: "FF8800" })).values).toEqual([]);
  });

  it("tanımlı sayıdan fazla girdi okunmaz", () => {
    expect(validateCreativeInputs(types, reader({ [inputName("c", 2)]: "fazladan cümle" })).values).toEqual([]);
  });
});

describe("tamamlanma ve süre", () => {
  it("eksik girdi sayısını hesaplar", () => {
    expect(completion(types, [])).toEqual({ required: 5, filled: 0, missing: 5 });
    expect(completion(types, [{ typeId: "k", position: 1 }, { typeId: "r", position: 1 }])).toEqual({ required: 5, filled: 2, missing: 3 });
  });

  it("sayı azaltılırsa fazladan kalan eski girdi sayılmaz", () => {
    expect(completion([{ ...types[2], count: 1 }], [{ typeId: "c", position: 1 }, { typeId: "c", position: 2 }]).filled).toBe(1);
  });

  it("son tarihe kadar düzenlenebilir", () => {
    const deadline = new Date("2027-03-01T10:00:00Z");
    expect(isEditableUntil(deadline, new Date("2027-03-01T09:59:00Z"))).toBe(true);
    expect(isEditableUntil(deadline, new Date("2027-03-01T10:01:00Z"))).toBe(false);
    expect(isEditableUntil(null, new Date())).toBe(true);
  });
});

describe("gizlilik", () => {
  it("girdiyi sahibi ve takım arkadaşları görür, başkası göremez", () => {
    expect(canViewInputsOf("a", "a", [])).toBe(true);
    expect(canViewInputsOf("a", "b", [])).toBe(false);
    expect(canViewInputsOf("a", "b", ["b", "c"])).toBe(true);
    expect(canViewInputsOf("organizator", "b", [])).toBe(false);
  });
});
