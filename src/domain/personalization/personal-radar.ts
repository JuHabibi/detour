import type { DetourCategory } from "@/domain/events/classify-event-category";

export const PERSONAL_RADAR_SLOTS = 2;

type FavoriteSignal = { id: string; category: DetourCategory | null };

/** Un vote par événement. Les goûts dispersés ne forcent aucun remplacement. */
export function preferredRadarCategory(
  favorites: readonly FavoriteSignal[],
): DetourCategory | null {
  const unique = new Map(favorites.map(({ id, category }) => [id, category]));
  const counts = new Map<DetourCategory, number>();
  for (const category of unique.values()) {
    if (!category || category === "Autre") continue;
    const count = (counts.get(category) ?? 0) + 1;
    if (count >= 3 && count > unique.size / 2) return category;
    counts.set(category, count);
  }
  return null;
}

export type RadarAlternative<T> = { replaces: string; event: T };

export function personalizeRadar<T extends { id: string; category: string }>(
  published: T[],
  alternatives: readonly RadarAlternative<T>[],
  snapshot: { category: DetourCategory; ids: ReadonlySet<string> } | null,
): T[] {
  if (!snapshot || !alternatives.length || published.length <= PERSONAL_RADAR_SLOTS) return published;

  // Les deux dernières places seulement. Aucun déplacement des cartes en tête.
  const result = [...published];
  for (const { replaces, event } of alternatives) {
    if (event.category !== snapshot.category || snapshot.ids.has(event.id)) continue;
    const index = published.findIndex((item) => item.id === replaces);
    if (index < published.length - PERSONAL_RADAR_SLOTS) continue;
    if (result.some((item) => item.id === event.id)) continue;
    result[index] = event;
  }
  return result;
}
