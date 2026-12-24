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
  /** Alan adı uygun mu? Kişisel e-postayla açılmış hesapta beyan edilen okul adresine bakılır. */
  emailDomainAllowed: boolean;
  allowedDomain: string;
  /** Kişisel e-postayla açılmış (öğrenciliği doğrulanmamış) hesap. */
  personalAccount?: boolean;
  /** Etkinlik ayarı: "Kişisel e-postayla başvuruya izin ver". */
  personalAllowed?: boolean;
}

export const PERSONAL_NOT_ALLOWED =
  "Bu etkinlik kişisel e-postayla açılmış hesapların başvurusunu kabul etmiyor; yalnızca okul e-postasıyla doğrulanmış hesaplar başvurabilir.";

/** Başvuru yapılamıyorsa nedenini, yapılabiliyorsa null döner. */
export function applicationBlocker(input: EligibilityInput): string | null {
  if (input.eventStatus !== "PUBLISHED") return "Bu etkinlik başvuruya açık değil.";
  if (!input.applicationPhaseOpen) return "Başvuru dönemi açık değil.";
  if (input.personalAccount) {
    if (!input.personalAllowed) return PERSONAL_NOT_ALLOWED;
    if (!input.emailDomainAllowed) {
      return `Bu etkinliğe yalnızca @${input.allowedDomain} uzantılı okul adresi olan öğrenciler başvurabilir.`;
    }
  } else if (!input.emailDomainAllowed) {
    return `Bu etkinliğe yalnızca @${input.allowedDomain} uzantılı öğrenci e-postasıyla başvurulabilir.`;
  }
  if (!input.emailVerified) return "Başvurmadan önce e-posta adresinizi doğrulamalısınız. Panelinizden doğrulama bağlantısı isteyebilirsiniz.";
  return null;
}
