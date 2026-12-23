import { describe, it, assert } from 'vitest';

import { matchGameKeywords, normalizeText } from '../../src/modules/applications/scoring/game-keywords.ts';
import { scoreGithub, type GithubRepo } from '../../src/modules/applications/scoring/github-score.ts';
import {
  fetchGithubProfile,
  parseGithubUsername,
} from '../../src/modules/applications/scoring/github-client.ts';
import {
  computeApplicantScore,
  normalizeRubric,
  rankApplicants,
  validateWeights,
  type ApplicantInput,
} from '../../src/modules/applications/scoring/application-score.ts';
import { DEFAULT_SCORING_CONFIG } from '../../src/modules/applications/scoring/types.ts';

const repo = (over: Partial<GithubRepo>): GithubRepo => ({
  name: 'repo',
  description: null,
  topics: [],
  language: null,
  fork: false,
  sizeKb: 100,
  hasReadme: false,
  ...over,
});

describe('oyun sözlüğü', () => {
  it('metni normalleştirir', () => {
    assert.equal(normalizeText('MyUnity_Game-2D'), 'my unity game 2 d');
    assert.equal(normalizeText('itch.io'), 'itch io');
  });

  it('motor adını güçlü kelime olarak yakalar', () => {
    const m = matchGameKeywords(repo({ name: 'space-shooter', language: 'GDScript', topics: ['godot'] }));
    assert.ok(m.matched.includes('godot'));
    assert.ok(m.matched.includes('gdscript'));
    assert.ok(m.isGameRepo);
  });

  it('kelime içindeki rastlantısal eşleşmeyi saymaz', () => {
    const m = matchGameKeywords(repo({ name: 'community-portal', description: 'Belediye duyuru sitesi' }));
    assert.equal(m.score, 0);
    assert.equal(m.isGameRepo, false);
  });

  it('tek zayıf kelime oyun deposu saydırmaz, birkaçı saydırır', () => {
    assert.equal(matchGameKeywords(repo({ description: 'physics notes' })).isGameRepo, false);
    assert.equal(
      matchGameKeywords(repo({ description: 'A pixel art platformer game' })).isGameRepo,
      true,
    );
  });

  it('Türkçe açıklamayı tanır', () => {
    const m = matchGameKeywords(repo({ description: 'Game jam için yaptığımız oyun' }));
    assert.ok(m.matched.includes('game jam'));
    assert.ok(m.matched.includes('oyun'));
  });
});

describe('GitHub ön puanı', () => {
  it('fork ve boş depoları saymaz', () => {
    const s = scoreGithub({
      username: 'x',
      activeDaysLast12Months: 0,
      repos: [
        repo({ name: 'unity-fork', topics: ['unity'], fork: true }),
        repo({ name: 'unity-empty', topics: ['unity'], sizeKb: 0 }),
      ],
    });
    assert.equal(s.total, 0);
  });

  it('oyun geliştiren aday, aynı aktivitedeki diğer adaydan yüksek puan alır', () => {
    const base = { username: 'x', activeDaysLast12Months: 60 };
    const generic = scoreGithub({
      ...base,
      repos: [repo({ name: 'todo-app' }), repo({ name: 'blog' }), repo({ name: 'notes' })],
    });
    const gamer = scoreGithub({
      ...base,
      repos: [
        repo({ name: 'dungeon', topics: ['godot', 'roguelike'] }),
        repo({ name: 'jam-2025', description: 'Ludum Dare entry' }),
        repo({ name: 'notes' }),
      ],
    });
    assert.ok(gamer.total > generic.total);
    assert.equal(gamer.gameRepoDetails.length, 2);
  });

  it('tavanları aşmaz ve 100 ile sınırlıdır', () => {
    const repos = Array.from({ length: 50 }, (_, i) =>
      repo({ name: `unity-game-${i}`, topics: ['unity'], hasReadme: true }),
    );
    const s = scoreGithub({ username: 'x', activeDaysLast12Months: 365, repos });
    assert.equal(s.total, 100);
  });
});

describe('GitHub kullanıcı adı', () => {
  it('URL ve düz adı kabul eder', () => {
    assert.equal(parseGithubUsername('https://github.com/ayse-dev'), 'ayse-dev');
    assert.equal(parseGithubUsername('github.com/ayse-dev/repo'), 'ayse-dev');
    assert.equal(parseGithubUsername('ayse-dev'), 'ayse-dev');
  });

  it('başka alan adlarını reddeder', () => {
    assert.equal(parseGithubUsername('https://evil.com/ayse'), null);
    assert.equal(parseGithubUsername('https://github.com.evil.com/ayse'), null);
    assert.equal(parseGithubUsername('javascript:alert(1)'), null);
  });
});

describe('GitHub kesintisi (kabul testi 21)', () => {
  it('ağ hatasında fırlatmaz, unavailable döner', async () => {
    const failingFetch = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    const r = await fetchGithubProfile('ayse-dev', { fetchImpl: failingFetch });
    assert.equal(r.status, 'unavailable');
  });

  it('GitHub 503 dönerse unavailable döner', async () => {
    const fetch503 = (async () => new Response('', { status: 503 })) as typeof fetch;
    const r = await fetchGithubProfile('ayse-dev', { fetchImpl: fetch503 });
    assert.equal(r.status, 'unavailable');
  });
});

const applicant = (over: Partial<ApplicantInput> = {}): ApplicantInput => ({
  applicationId: 'a1',
  category: 'PROGRAMMER',
  gpa: 3,
  grade: 1,
  previouslyRejected: false,
  submittedAt: new Date('2027-01-10T10:00:00Z'),
  github: { status: 'scored', score: 50 },
  reviews: [
    { reviewerId: 'o1', rubric: { portfolio: 3, experience: 3, tech: 3, motivation: 3 } },
  ],
  ...over,
});

describe('aday puanı', () => {
  it('varsayılan ağırlıklar geçerli', () => {
    assert.deepEqual(validateWeights(DEFAULT_SCORING_CONFIG.weights.PROGRAMMER), []);
    assert.deepEqual(validateWeights(DEFAULT_SCORING_CONFIG.weights.DESIGNER), []);
  });

  it('toplamı 100 olmayan ağırlıkları reddeder (kabul testi 15 benzeri)', () => {
    const bad = { ...DEFAULT_SCORING_CONFIG.weights.PROGRAMMER, github: 40 };
    assert.equal(validateWeights(bad).length, 1);
  });

  it('rubrik dışı puanı reddeder', () => {
    assert.throws(() => normalizeRubric(0), RangeError);
    assert.throws(() => normalizeRubric(6), RangeError);
    assert.throws(() => normalizeRubric(2.5), RangeError);
  });

  it('elle hesaplanan değerle aynı sonucu verir', () => {
    // gpa 3/4*15=11.25, github 0.5*25=12.5, rubrikler 0.5*(20+20+10+10)=30 -> 53.75
    const s = computeApplicantScore(applicant());
    assert.equal(s.baseScore, 53.75);
    assert.equal(s.total, 53.75);
  });

  it('2.-3. sınıf ve önceki ret bonusu ekler', () => {
    const s = computeApplicantScore(applicant({ grade: 2, previouslyRejected: true }));
    assert.equal(s.bonus, 20);
    assert.equal(s.total, 73.75);
  });

  it('organizatörler arası büyük farkı işaretler', () => {
    const s = computeApplicantScore(
      applicant({
        reviews: [
          { reviewerId: 'o1', rubric: { portfolio: 5, experience: 5, tech: 5, motivation: 5 } },
          { reviewerId: 'o2', rubric: { portfolio: 1, experience: 1, tech: 1, motivation: 1 } },
        ],
      }),
    );
    assert.equal(s.needsDiscussion, true);
  });

  it('GitHub alınamadıysa puanlamaya devam eder ama işaretler', () => {
    const s = computeApplicantScore(applicant({ github: { status: 'pending' } }));
    assert.equal(s.githubPending, true);
    assert.equal(s.baseScore, 41.25);
  });

  it('organizatör GitHub puanını değiştirebilir', () => {
    const s = computeApplicantScore(
      applicant({
        reviews: [
          {
            reviewerId: 'o1',
            rubric: { portfolio: 3, experience: 3, tech: 3, motivation: 3 },
            githubOverride: 100,
          },
        ],
      }),
    );
    assert.equal(s.baseScore, 66.25);
  });
});

describe('sıralama', () => {
  it('kontenjana göre asil/yedek ayırır, eşitlikte motivasyona ve başvuru zamanına bakar', () => {
    const mk = (id: string, motivation: number, minute: number) =>
      computeApplicantScore(
        applicant({
          applicationId: id,
          submittedAt: new Date(`2027-01-10T10:${String(minute).padStart(2, '0')}:00Z`),
          github: { status: 'scored', score: motivation === 5 ? 0 : 40 },
          reviews: [{ reviewerId: 'o1', rubric: { portfolio: 3, experience: 3, tech: 3, motivation } }],
        }),
      );
    // b ve c 51.25 ile eşit (b daha erken başvurdu); a ve d 46.25 ile eşit (a motivasyonda önde).
    const scores = [mk('a', 5, 5), mk('b', 3, 1), mk('c', 3, 2), mk('d', 1, 0)];
    const ranked = rankApplicants(scores, {
      PROGRAMMER: { main: 2, reserve: 1 },
      DESIGNER: { main: 0, reserve: 0 },
    });
    const order = ranked.PROGRAMMER.map((r) => `${r.applicationId}:${r.selection}`);
    assert.deepEqual(order.slice(0, 3).map((x) => x.split(':')[1]), ['ASIL', 'ASIL', 'YEDEK']);
    // b ile c eşitse erken başvuran b önde olmalı
    const ib = order.findIndex((x) => x.startsWith('b:'));
    const ic = order.findIndex((x) => x.startsWith('c:'));
    assert.ok(ib < ic);
  });

  it('değerlendirilmemiş adayı sıralamaya koymaz', () => {
    const s = computeApplicantScore(applicant({ reviews: [] }));
    const ranked = rankApplicants([s], {
      PROGRAMMER: { main: 1, reserve: 0 },
      DESIGNER: { main: 0, reserve: 0 },
    });
    assert.equal(ranked.PROGRAMMER[0]?.selection, 'DEGERLENDIRILMEDI');
  });
});
