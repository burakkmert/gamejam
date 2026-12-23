// GitHub API istemcisi. Uygulamada arka plan işi (pg-boss) içinden çağrılır,
// kullanıcı isteğini bekletmez. GitHub erişilemezse hata fırlatmaz,
// "unavailable" döner; aday puanı "bekliyor" kalır (kabul testi 21).

import type { GithubProfileData, GithubRepo } from './github-score.ts';

const USERNAME_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

/**
 * Başvurudaki GitHub alanından kullanıcı adını çıkarır.
 * Sadece github.com kabul edilir; böylece sunucu, kullanıcının verdiği
 * rastgele bir adrese istek atmaz (SSRF koruması).
 */
export function parseGithubUsername(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;

  if (USERNAME_RE.test(raw)) return raw;

  let url: URL;
  try {
    url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (host !== 'github.com' && host !== 'www.github.com') return null;

  const first = url.pathname.split('/').filter(Boolean)[0] ?? '';
  return USERNAME_RE.test(first) ? first : null;
}

export type GithubFetchResult =
  | { status: 'ok'; data: GithubProfileData }
  | { status: 'not_found' }
  | { status: 'unavailable'; reason: string };

export interface GithubClientOptions {
  token?: string;
  timeoutMs?: number;
  /** README kontrolü yapılacak en fazla depo sayısı (API kotasını korur). */
  maxReposToInspect?: number;
  fetchImpl?: typeof fetch;
}

interface ApiRepo {
  name: string;
  description: string | null;
  topics?: string[];
  language: string | null;
  fork: boolean;
  size: number;
}

export async function fetchGithubProfile(
  username: string,
  opts: GithubClientOptions = {},
): Promise<GithubFetchResult> {
  const { token, timeoutMs = 8000, maxReposToInspect = 30, fetchImpl = fetch } = opts;
  if (!USERNAME_RE.test(username)) return { status: 'not_found' };

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'baun-game-jam-platform',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const get = (url: string, init: RequestInit = {}) =>
    fetchImpl(url, { ...init, headers, signal: AbortSignal.timeout(timeoutMs) });

  try {
    const reposRes = await get(
      `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&sort=pushed&type=owner`,
    );
    if (reposRes.status === 404) return { status: 'not_found' };
    if (!reposRes.ok) return { status: 'unavailable', reason: `repos HTTP ${reposRes.status}` };

    const apiRepos = (await reposRes.json()) as ApiRepo[];
    const inspect = apiRepos.filter((r) => !r.fork && r.size > 0).slice(0, maxReposToInspect);

    const readmeChecks = await Promise.all(
      inspect.map(async (r) => {
        const res = await get(
          `https://api.github.com/repos/${encodeURIComponent(username)}/${encodeURIComponent(r.name)}/readme`,
          { method: 'HEAD' },
        );
        return [r.name, res.ok] as const;
      }),
    );
    const hasReadme = new Map(readmeChecks);

    const repos: GithubRepo[] = apiRepos.map((r) => ({
      name: r.name,
      description: r.description,
      topics: r.topics ?? [],
      language: r.language,
      fork: r.fork,
      sizeKb: r.size,
      hasReadme: hasReadme.get(r.name) ?? false,
    }));

    const activeDaysLast12Months = token ? await fetchActiveDays(username, get) : 0;

    return { status: 'ok', data: { username, activeDaysLast12Months, repos } };
  } catch (err) {
    // Zaman aşımı, DNS, bağlantı hatası: sistem çalışmaya devam eder.
    const reason = err instanceof Error ? err.name : 'unknown';
    return { status: 'unavailable', reason };
  }
}

/** Katkı takvimi sadece GraphQL'de ve token ile alınabilir. */
async function fetchActiveDays(
  username: string,
  get: (url: string, init?: RequestInit) => Promise<Response>,
): Promise<number> {
  const query = `query($login: String!) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar { weeks { contributionDays { contributionCount } } }
      }
    }
  }`;
  const res = await get('https://api.github.com/graphql', {
    method: 'POST',
    body: JSON.stringify({ query, variables: { login: username } }),
  });
  if (!res.ok) return 0;

  const json = (await res.json()) as {
    data?: {
      user?: {
        contributionsCollection: {
          contributionCalendar: { weeks: { contributionDays: { contributionCount: number }[] }[] };
        };
      };
    };
  };
  const weeks = json.data?.user?.contributionsCollection.contributionCalendar.weeks ?? [];
  return weeks.flatMap((w) => w.contributionDays).filter((d) => d.contributionCount > 0).length;
}
