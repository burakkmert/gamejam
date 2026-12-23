// Arşiv kuralları (saf fonksiyonlar, birim testli).
// - Arşivde kişisel veri yoktur: sorgular yalnızca izinli alanları seçer (aşağıdaki listeye göre test edilir).
// - Kabul testi 20: her etkinlik kendi tema sürümüyle görünür; yeni etkinlik ya da yeni tema eskiyi değiştirmez.

/** Arşiv sorgularında hiçbir zaman seçilmemesi gereken alanlar. */
export const FORBIDDEN_PUBLIC_FIELDS = [
  "email",
  "phone",
  "studentNumber",
  "gpa",
  "grade",
  "transcriptFileId",
  "transcriptFile",
  "passwordHash",
  "hourlyRate",
  "amount",
  "amountDelta",
  "payouts",
  "applications",
  "comment",
] as const;

/** Bir Prisma `select` nesnesinde (iç içe) yasak alan var mı? Varsa yollarını döndürür. */
export function forbiddenFieldsIn(select: unknown, path = ""): string[] {
  if (!select || typeof select !== "object") return [];
  const found: string[] = [];
  for (const [key, value] of Object.entries(select as Record<string, unknown>)) {
    const here = path ? `${path}.${key}` : key;
    if ((FORBIDDEN_PUBLIC_FIELDS as readonly string[]).includes(key) && value) found.push(here);
    if (value && typeof value === "object") found.push(...forbiddenFieldsIn(value, here));
  }
  return found;
}

/**
 * Etkinliğin teması: etkinliğin kendi aktif tema sürümü. Başka etkinliğin ya da aynı etkinliğin
 * sonradan eklenen taslak sürümleri sonucu değiştirmez.
 */
export function resolveEventTheme<T extends { id: string; eventId: string }>(
  event: { id: string; activeThemeId: string | null },
  themes: readonly T[],
): T | null {
  if (!event.activeThemeId) return null;
  return themes.find((t) => t.id === event.activeThemeId && t.eventId === event.id) ?? null;
}
