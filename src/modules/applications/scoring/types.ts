// Aday puanlama sisteminin ortak tipleri ve varsayılan ayarları.
// Buradaki tüm sayılar varsayılandır; gerçek değerler etkinlik ayarlarından
// (EventSettings) okunur ve yönetim panelinden değiştirilir (madde 20).

export type Category = 'PROGRAMMER' | 'DESIGNER';

export type CriterionKey =
  | 'gpa'
  | 'github'
  | 'portfolio'
  | 'experience'
  | 'tech'
  | 'motivation';

export const CRITERIA: readonly CriterionKey[] = [
  'gpa',
  'github',
  'portfolio',
  'experience',
  'tech',
  'motivation',
];

/** Organizatörün 1–5 arası rubrikle puanladığı kriterler. */
export type RubricKey = 'portfolio' | 'experience' | 'tech' | 'motivation';

export type CriterionWeights = Record<CriterionKey, number>;

export interface ScoringConfig {
  /** Kategori bazlı ağırlıklar; her kategoride toplam 100 olmalı. */
  weights: Record<Category, CriterionWeights>;
  /** Not ortalamasının üst sınırı (4'lük sistem). */
  gpaMax: number;
  bonuses: {
    /** Öncelikli sınıflar (varsayılan: 2. ve 3. sınıf). */
    priorityGrades: number[];
    gradeBonus: number;
    previouslyRejectedBonus: number;
  };
  /** Organizatör puanları arasındaki fark bu değeri aşarsa aday "tartışılacak" olur. */
  disagreementThreshold: number;
}

export const DEFAULT_SCORING_CONFIG: ScoringConfig = {
  weights: {
    PROGRAMMER: { gpa: 15, github: 25, portfolio: 20, experience: 20, tech: 10, motivation: 10 },
    DESIGNER: { gpa: 15, github: 5, portfolio: 35, experience: 20, tech: 10, motivation: 15 },
  },
  gpaMax: 4,
  bonuses: {
    priorityGrades: [2, 3],
    gradeBonus: 10,
    previouslyRejectedBonus: 10,
  },
  disagreementThreshold: 20,
};
