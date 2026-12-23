// Oyun sözlüğü: bir GitHub deposunun oyun geliştirmeyle ilgili olup olmadığını
// adı, açıklaması, konu etiketleri ve dili üzerinden tahmin eder.
// Sözlük panelden düzenlenir; burası yalnızca varsayılanı tanımlar.

export interface KeywordDictionary {
  /** Neredeyse kesin oyun işareti olan kelimeler (motor, jam, oyun platformu). */
  strong: string[];
  /** Tek başına zayıf ama birlikte anlamlı kelimeler.
   *  Kelime başı eşleştiği için "game", "games" ve "gameplay"i de yakalar;
   *  bu yüzden aynı kökten ikinci bir kelime eklenmez (çift sayılır). */
  weak: string[];
  strongWeight: number;
  weakWeight: number;
  /** Bir deponun "oyun deposu" sayılması için gereken en az sözlük puanı. */
  gameRepoThreshold: number;
}

export const DEFAULT_GAME_DICTIONARY: KeywordDictionary = {
  strong: [
    'unity', 'godot', 'unreal', 'gamemaker', 'phaser',
    'pygame', 'love2d', 'monogame', 'bevy', 'defold', 'construct 3', 'rpg maker',
    'game jam', 'gamejam', 'ludum dare', 'ludumdare', 'gmtk', 'itch.io',
    'gdscript', 'shaderlab', 'oyun motoru',
  ],
  weak: [
    'game', 'oyun', 'platformer', 'roguelike', 'roguelite', 'rpg', 'fps',
    'puzzle', 'shader', 'sprite', 'tilemap', 'level design', 'physics', 'gameplay',
    'pixel art', 'multiplayer', 'npc', 'arcade',
  ],
  strongWeight: 3,
  weakWeight: 1,
  gameRepoThreshold: 3,
};

export interface RepoText {
  name: string;
  description: string | null;
  topics: string[];
  language: string | null;
}

export interface KeywordMatch {
  score: number;
  matched: string[];
  isGameRepo: boolean;
}

/**
 * Metni karşılaştırılabilir hâle getirir:
 * "MyUnity_Game-2D" -> "my unity game 2 d", "itch.io" -> "itch io".
 */
export function normalizeText(text: string): string {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2') // camelCase ayır
    .toLowerCase()
    .replace(/[^a-z0-9çğıöşü]+/g, ' ')
    .trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Kelime başı eşleşmesi: "unity" -> "unity game" eşleşir, "community" eşleşmez.
 * Sona ek gelebilir: "game" -> "games", "gameplay".
 */
function containsWordPrefix(haystack: string, keyword: string): boolean {
  const kw = normalizeText(keyword);
  if (!kw) return false;
  return new RegExp(`(^| )${escapeRegExp(kw)}`).test(haystack);
}

export function matchGameKeywords(
  repo: RepoText,
  dict: KeywordDictionary = DEFAULT_GAME_DICTIONARY,
): KeywordMatch {
  const haystack = normalizeText(
    [repo.name, repo.description ?? '', repo.topics.join(' '), repo.language ?? ''].join(' '),
  );

  const matched: string[] = [];
  let score = 0;

  // Her kelime depo başına en fazla bir kez sayılır.
  for (const kw of dict.strong) {
    if (containsWordPrefix(haystack, kw)) {
      matched.push(kw);
      score += dict.strongWeight;
    }
  }
  for (const kw of dict.weak) {
    if (containsWordPrefix(haystack, kw)) {
      matched.push(kw);
      score += dict.weakWeight;
    }
  }

  return { score, matched, isGameRepo: score >= dict.gameRepoThreshold };
}
