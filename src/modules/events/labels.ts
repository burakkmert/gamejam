import type { EventRole } from "@/generated/prisma/client";

export const ROLE_LABELS: Record<EventRole, string> = {
  ORGANIZER: "Organizatör",
  INSTRUCTOR: "Eğitmen",
  ASSISTANT_INSTRUCTOR: "Yardımcı eğitmen",
  JURY: "Jüri",
  PARTICIPANT: "Katılımcı",
  APPLICANT: "Başvuru sahibi",
};
