// Başvuru yapılabilir mi? (saf fonksiyon)

import type { ApplicationStatus, EventStatus } from "@/generated/prisma/client";

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  SUBMITTED: "Değerlendiriliyor",
  ACCEPTED: "Kabul edildi — katılım onayınız bekleniyor",
  RESERVE: "Yedek listede",
  REJECTED: "Kabul edilmedi",
  CONFIRMED: "Katılım onaylandı",
  DECLINED: "Katılmayacağınızı bildirdiniz",
  EXPIRED: "Onay süresi doldu",
  WITHDRAWN: "Geri çekildi",
};

export interface EligibilityInput {
  eventStatus: EventStatus;
  applicationPhaseOpen: boolean;
  emailVerified: boolean;
  emailDomainAllowed: boolean;
  allowedDomain: string;
}

/** Başvuru yapılamıyorsa nedenini, yapılabiliyorsa null döner. */
export function applicationBlocker(input: EligibilityInput): string | null {
  if (input.eventStatus !== "PUBLISHED") return "Bu etkinlik başvuruya açık değil.";
  if (!input.applicationPhaseOpen) return "Başvuru dönemi açık değil.";
  if (!input.emailDomainAllowed) {
    return `Bu etkinliğe yalnızca @${input.allowedDomain} uzantılı öğrenci e-postasıyla başvurulabilir.`;
  }
  if (!input.emailVerified) return "Başvurmadan önce e-posta adresinizi doğrulamalısınız. Panelinizden doğrulama bağlantısı isteyebilirsiniz.";
  return null;
}
