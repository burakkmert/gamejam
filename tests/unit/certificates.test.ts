import { describe, expect, it } from "vitest";
import {
  CERTIFICATE_NUMBER_PATTERN,
  certificateKey,
  fillCertificateText,
  formatCertificateNumber,
  participantEligible,
  verificationResult,
} from "@/modules/certificates/rules";

describe("belge doğrulama (kabul testi 22)", () => {
  it("düzenlenmiş belge geçerlidir", () => {
    expect(verificationResult("ISSUED")).toEqual({ valid: true, label: "GEÇERLİ" });
  });

  it("iptal edilen belge geçersizdir", () => {
    expect(verificationResult("REVOKED")).toEqual({ valid: false, label: "GEÇERSİZ — bu belge iptal edilmiştir" });
  });

  it("henüz üretilmemiş ya da üretilemeyen belge de geçerli sayılmaz", () => {
    expect(verificationResult("PENDING").valid).toBe(false);
    expect(verificationResult("FAILED").valid).toBe(false);
  });
});

describe("belge numarası", () => {
  it("biçime uyar ve karışabilecek karakter içermez", () => {
    const number = formatCertificateNumber(2026, new Uint8Array([0, 1, 2, 3, 250, 251, 252, 255]));
    expect(number).toMatch(CERTIFICATE_NUMBER_PATTERN);
    expect(number.slice(8)).not.toMatch(/[01ILO]/);
  });

  it("farklı rastgele baytlar farklı numara üretir", () => {
    expect(formatCertificateNumber(2026, new Uint8Array(8).fill(1))).not.toBe(formatCertificateNumber(2026, new Uint8Array(8).fill(2)));
  });

  it("aynı kişiye aynı belge için anahtar aynıdır (iki kez tanımlanmaz)", () => {
    expect(certificateKey("e", "u", "PARTICIPANT")).toBe(certificateKey("e", "u", "PARTICIPANT", ""));
    expect(certificateKey("e", "u", "AWARD", "Birinci")).not.toBe(certificateKey("e", "u", "AWARD", "Halkın favorisi"));
  });
});

describe("otomatik tanımlama koşulu", () => {
  it("devam eşiği her zaman, oyun teslimi ayara göre şarttır", () => {
    expect(participantEligible({ meetsAttendance: true, hasSubmission: true, requiresSubmission: true })).toBe(true);
    expect(participantEligible({ meetsAttendance: true, hasSubmission: false, requiresSubmission: true })).toBe(false);
    expect(participantEligible({ meetsAttendance: true, hasSubmission: false, requiresSubmission: false })).toBe(true);
    expect(participantEligible({ meetsAttendance: false, hasSubmission: true, requiresSubmission: false })).toBe(false);
  });

  it("belge metnini doldurur", () => {
    expect(fillCertificateText("{{ad}} — {{etkinlik}} — {{odul}}", { ad: "Ayşe", etkinlik: "Jam 2026", odul: "Birinci" })).toBe("Ayşe — Jam 2026 — Birinci");
  });
});
