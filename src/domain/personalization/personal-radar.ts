export const PERSONAL_RADAR_SLOTS = 2;
export const MAX_RADAR_ALTERNATIVES = 12;
export const MIN_RADAR_FAVORITES = 3;

export type RadarAlternative<T> = { replaces: string[]; conflicts: string[]; event: T };
export type RadarSimilarity = { id: string; coverage: number; nearest: number[] };
export type RadarMatch = { id: string; replaces: string };

// Seuils de similarité cosinus à calibrer sur le catalogue. Jamais des probabilités.
const MIN_SECOND_NEIGHBOR = 0.45;
const MIN_MEAN = 0.55;
const MIN_GAIN = 0.05;

/** Affinité locale avec deux favoris distincts, sans moyenner tous les goûts du compte. */
export function rankRadarMatches(rows: RadarSimilarity[], slots: string[]): RadarMatch[] {
  const scores = new Map<string, number>();
  for (const { id, coverage, nearest } of rows) {
    if (coverage < MIN_RADAR_FAVORITES || nearest.length !== 2 || !nearest.every(Number.isFinite)) continue;
    scores.set(id, (nearest[0] + nearest[1]) / 2);
  }

  const matches: RadarMatch[] = [];
  for (const { id, nearest } of rows) {
    const score = scores.get(id);
    if (slots.includes(id) || score === undefined || score < MIN_MEAN || nearest[1] < MIN_SECOND_NEIGHBOR) continue;
    for (const replaces of slots) {
      const current = scores.get(replaces);
      if (current !== undefined && score - current >= MIN_GAIN) matches.push({ id, replaces });
    }
  }
  // Meilleure découverte d'abord, puis carte la moins proche. Ordre stable à égalité.
  return matches.sort((a, b) => scores.get(b.id)! - scores.get(a.id)!
    || scores.get(a.replaces)! - scores.get(b.replaces)!
    || a.id.localeCompare(b.id));
}

export function personalizeRadar<T extends { id: string }>(
  published: T[],
  alternatives: readonly RadarAlternative<T>[],
  snapshot: { matches: RadarMatch[]; ids: ReadonlySet<string> } | null,
): T[] {
  if (!snapshot || !alternatives.length || published.length <= PERSONAL_RADAR_SLOTS) return published;

  const result = [...published];
  for (const { id, replaces } of snapshot.matches) {
    const index = result.findIndex(item => item.id === replaces);
    if (index < published.length - PERSONAL_RADAR_SLOTS || published[index].id !== replaces) continue;
    if (snapshot.ids.has(id) || result.some(item => item.id === id)) continue;
    const option = alternatives.find(item => item.event.id === id);
    if (!option?.replaces.includes(replaces) || result.some(item => option.conflicts.includes(item.id))) continue;
    result[index] = option.event;
  }
  return result;
}
