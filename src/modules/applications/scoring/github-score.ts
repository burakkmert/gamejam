// GitHub ön puanı (0–100). Saf fonksiyon: ağ erişimi yapmaz, veriyi
// github-client.ts getirir. Bu ayrım sayesinde puanlama ağ olmadan test edilir.

import {
  DEFAULT_GAME_DICTIONARY,
  matchGameKeywords,
  type KeywordDictionary,
} from './game-keywords.ts';

export interface GithubRepo {
  name: string;
  description: string | null;
  topics: string[];
  language: string | null;
  fork: boolean;
  sizeKb: number;
  hasReadme: boolean;
}

export interface GithubProfileData {
  username: string;
  /** Son 12 ayda en az bir katkı yapılan gün sayısı. */
  activeDaysLast12Months: number;
  repos: GithubRepo[];
}

/** Bir sinyalin en fazla kaç puan verdiği ve tam puana hangi sayıda ulaştığı. */
export interface SignalConfig {
  max: number;
  fullAt: number;
}

export interface GithubScoreConfig {
  activity: SignalConfig;
  ownRepos: SignalConfig;
  gameRepos: SignalConfig;
  documentedRepos: SignalConfig;
}

export const DEFAULT_GITHUB_SCORE_CONFIG: GithubScoreConfig = {
  activity: { max: 30, fullAt: 100 }, // 100 aktif gün = tam puan
  ownRepos: { max: 20, fullAt: 8 },
  gameRepos: { max: 40, fullAt: 3 }, // oyunla ilgilenenlere ek avantaj
  documentedRepos: { max: 10, fullAt: 5 },
};

export interface GithubScoreBreakdown {
  total: number;
  activity: number;
  ownRepos: number;
  gameRepos: number;
  documentedRepos: number;
  /** Organizatöre gösterilecek gerekçe: hangi depolar oyun deposu sayıldı. */
  gameRepoDetails: { name: string; matched: string[] }[];
}

/** Tavanlı doğrusal puan: 0 -> 0, fullAt ve üstü -> max. */
function capped(count: number, { max, fullAt }: SignalConfig): number {
  if (count <= 0 || fullAt <= 0) return 0;
  return Math.min(count / fullAt, 1) * max;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function scoreGithub(
  data: GithubProfileData,
  dict: KeywordDictionary = DEFAULT_GAME_DICTIONARY,
  cfg: GithubScoreConfig = DEFAULT_GITHUB_SCORE_CONFIG,
): GithubScoreBreakdown {
  // Fork'lar ve boş depolar sayılmaz: 50 boş depo açarak puan şişirilemez.
  const own = data.repos.filter((r) => !r.fork && r.sizeKb > 0);

  const gameRepoDetails = own
    .map((r) => ({ name: r.name, match: matchGameKeywords(r, dict) }))
    .filter((x) => x.match.isGameRepo)
    .map((x) => ({ name: x.name, matched: x.match.matched }));

  const activity = capped(data.activeDaysLast12Months, cfg.activity);
  const ownRepos = capped(own.length, cfg.ownRepos);
  const gameRepos = capped(gameRepoDetails.length, cfg.gameRepos);
  const documentedRepos = capped(own.filter((r) => r.hasReadme).length, cfg.documentedRepos);

  return {
    total: round1(activity + ownRepos + gameRepos + documentedRepos),
    activity: round1(activity),
    ownRepos: round1(ownRepos),
    gameRepos: round1(gameRepos),
    documentedRepos: round1(documentedRepos),
    gameRepoDetails,
  };
}
