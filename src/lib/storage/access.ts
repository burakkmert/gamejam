// Dosyaya kimin erişebileceği. Saf fonksiyon; birim testlidir (kabul testi 06).

import type { FileBucket } from "@/generated/prisma/client";
import { can, type EventActor } from "@/lib/authz/permissions";

export interface FileAccessContext {
  file: {
    bucket: FileBucket;
    uploadedById: string | null;
    eventId: string | null;
    deletedAt: Date | null;
    /** Depolama anahtarının başı dosyanın türünü söyler: "transcript/...", "material/...". */
    storageKey: string;
  };
  /** Giriş yapmamışsa null. */
  user: { id: string; isSystemAdmin: boolean } | null;
  /** Dosyanın etkinliğindeki rolleri (etkinliği yoksa ya da rolü yoksa null). */
  eventActor: EventActor | null;
}

/**
 * - Silinmiş dosyaya kimse erişemez.
 * - Herkese açık kovadaki dosyalar (logo, kapak) herkese açıktır.
 * - Transkript: yalnızca yükleyen kişi, o etkinlikte başvuruları görme izni olan kişi
 *   (organizatör) ve sistem yöneticisi.
 * - Eğitim materyali: o etkinlikte eğitim programını görme izni olanlar
 *   (katılımcı, eğitmen, organizatör). Başka etkinliğin katılımcısı göremez.
 */
export function canAccessFile({ file, user, eventActor }: FileAccessContext): boolean {
  if (file.deletedAt) return false;
  if (file.bucket === "PUBLIC") return true;
  if (!user) return false;
  if (user.isSystemAdmin) return true;
  if (file.uploadedById === user.id) return true;
  if (file.eventId && eventActor && eventActor.eventId === file.eventId) {
    const permission = file.storageKey.startsWith("material/") ? "trainings.view" : "applications.view";
    return can(eventActor, permission);
  }
  return false;
}
