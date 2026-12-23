import type { ApplicationCategory } from "@/generated/prisma/client";
import type { SelectionStatus } from "./scoring/application-score";

export const CATEGORY_LABELS: Record<ApplicationCategory, string> = {
  PROGRAMMER: "Programcı",
  DESIGNER: "Tasarımcı",
};

export const SELECTION_LABELS: Record<SelectionStatus, string> = {
  ASIL: "Asil",
  YEDEK: "Yedek",
  LISTE_DISI: "Liste dışı",
  DEGERLENDIRILMEDI: "Değerlendirilmedi",
};

export const DECISION_LABELS = { ACCEPT: "Kabul", RESERVE: "Yedek", REJECT: "Ret" } as const;

export const CRITERION_LABELS = {
  gpa: "Not ortalaması",
  github: "GitHub",
  portfolio: "Portfolyo",
  experience: "Oyun geliştirme deneyimi",
  tech: "Teknoloji / araç bilgisi",
  motivation: "Motivasyon",
} as const;

export const RUBRIC_KEYS = ["portfolio", "experience", "tech", "motivation"] as const;
