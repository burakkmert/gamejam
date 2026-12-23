// Sertifika kuralları (saf fonksiyonlar, birim testli). Kabul testi 22: iptal edilen belge geçersizdir.

import type { CertificateStatus, CertificateType } from "@/generated/prisma/client";

export const CERTIFICATE_TYPE_LABELS: Record<CertificateType, string> = {
  PARTICIPANT: "Katılım belgesi",
  INSTRUCTOR: "Eğitmen teşekkür belgesi",
  ASSISTANT: "Yardımcı eğitmen teşekkür belgesi",
  JURY: "Jüri teşekkür belgesi",
  AWARD: "Başarı belgesi",
};

export const CERTIFICATE_STATUS_LABELS: Record<CertificateStatus, string> = {
  PENDING: "Üretiliyor",
  ISSUED: "Düzenlendi",
  FAILED: "Üretilemedi",
  REVOKED: "İptal edildi",
};

export const DEFAULT_CERTIFICATE_TEXT: Record<CertificateType, { title: string; body: string }> = {
  PARTICIPANT: {
    title: "Katılım Belgesi",
    body: "{{ad}}, {{etkinlik}} oyun geliştirme kampının eğitimlerini başarıyla tamamlamış ve Game Jam'de oyun geliştirmiştir.",
  },
  INSTRUCTOR: { title: "Teşekkür Belgesi", body: "{{ad}}, {{etkinlik}} kapsamında eğitmen olarak değerli katkılar sunmuştur." },
  ASSISTANT: { title: "Teşekkür Belgesi", body: "{{ad}}, {{etkinlik}} kapsamında yardımcı eğitmen olarak değerli katkılar sunmuştur." },
  JURY: { title: "Teşekkür Belgesi", body: "{{ad}}, {{etkinlik}} Game Jam jürisinde görev almıştır." },
  AWARD: { title: "Başarı Belgesi", body: "{{ad}}, {{etkinlik}} Game Jam'de {{odul}} ödülünü kazanmıştır." },
};

/** Belge metnindeki değişkenleri doldurur. Yalnızca bilinen üç değişken vardır. */
export function fillCertificateText(text: string, values: { ad: string; etkinlik: string; odul?: string }): string {
  return text
    .replaceAll("{{ad}}", values.ad)
    .replaceAll("{{etkinlik}}", values.etkinlik)
    .replaceAll("{{odul}}", values.odul ?? "");
}

/** Aynı kişiye aynı belgenin iki kez tanımlanmaması için anahtar. */
export function certificateKey(eventId: string, userId: string, type: CertificateType, detail = ""): string {
  return `${eventId}:${userId}:${type}:${detail}`;
}

/** Karışabilecek karakterler (0/O, 1/I/L) olmadan 31 karakterlik alfabe. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Belge numarası: GJ-2026-XXXX-XXXX. Rastgele baytlar dışarıdan verilir (testte sabit). */
export function formatCertificateNumber(year: number, random: Uint8Array): string {
  const chars = Array.from(random.slice(0, 8), (b) => ALPHABET[b % ALPHABET.length]).join("");
  return `GJ-${year}-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export const CERTIFICATE_NUMBER_PATTERN = /^GJ-\d{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/;

/**
 * Doğrulama sayfasında gösterilecek durum.
 * Yalnızca düzenlenmiş ve iptal edilmemiş belge geçerlidir; iptal edilen belge her zaman "geçersiz".
 */
export function verificationResult(status: CertificateStatus): { valid: boolean; label: string } {
  switch (status) {
    case "ISSUED":
      return { valid: true, label: "GEÇERLİ" };
    case "REVOKED":
      return { valid: false, label: "GEÇERSİZ — bu belge iptal edilmiştir" };
    default:
      return { valid: false, label: "GEÇERSİZ — belge henüz düzenlenmedi" };
  }
}

/** Katılım belgesi koşulu: devam eşiği her zaman; ayara göre oyun teslimi de. */
export function participantEligible(input: { meetsAttendance: boolean; hasSubmission: boolean; requiresSubmission: boolean }): boolean {
  return input.meetsAttendance && (!input.requiresSubmission || input.hasSubmission);
}
