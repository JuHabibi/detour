import { classifyEventCategory, type DetourCategory } from "@/domain/events/classify-event-category";
import { isRadarEligibleAvailability } from "@/domain/events/event-availability";
import { PERSONAL_RADAR_SLOTS } from "@/domain/personalization/personal-radar";
import type { AiHighlightAssessment } from "./highlight-assessment";
import type { EventHighlight } from "./select-detour-highlights";
import {
  AI_DETOUR_DEFAULT_LIMIT,
  buildRadarDiscoveryKey,
  pickComparableAlternative,
  type AssessedCandidate,
} from "./select-ai-detour-highlights";
import { isPlanningEligible, MIN_AI_PLANNING_VALUE } from "./select-planning-events";

/**
 * Réserve publique par catégorie, calculée sur la même évaluation que le Radar.
 * Une alternative reste valable même si l'autre n'est pas utilisée.
 */
export function buildRadarAlternatives(
  highlights: EventHighlight[],
  shortlist: EventHighlight[],
  assessments: AiHighlightAssessment[],
  now: Date,
): Array<{ replaces: string; highlight: EventHighlight }> {
  if (highlights.length !== AI_DETOUR_DEFAULT_LIMIT || !assessments.length) return [];
  const slots = highlights.slice(-PERSONAL_RADAR_SLOTS).filter(
    (h) => h.slot === "wildcard" && h.selectionSource === "ai",
  );
  if (!slots.length) return [];

  const published = new Set(highlights.map((h) => buildRadarDiscoveryKey(h.event)));
  const byId = new Map(assessments.map((a) => [a.eventId, a]));
  const pools = new Map<DetourCategory, AssessedCandidate[]>();
  shortlist.forEach((candidate, index) => {
    const { event } = candidate;
    const assessment = byId.get(event.id);
    if (!assessment || assessment.planningNeed < MIN_AI_PLANNING_VALUE) return;
    if (!isPlanningEligible(event, now) || !isRadarEligibleAvailability(event.availabilityStatus)) return;
    if (published.has(buildRadarDiscoveryKey(event))) return;
    const category = classifyEventCategory(event);
    if (category === "Autre") return;
    const pool = pools.get(category) ?? [];
    pool.push({ candidate, assessment, index });
    pools.set(category, pool);
  });

  const alternatives: Array<{ replaces: string; highlight: EventHighlight }> = [];
  for (const [category, pool] of pools) {
    const usedIds = new Set(highlights.map((h) => h.event.id));
    const previous: EventHighlight[] = [];
    for (const slot of slots) {
      if (classifyEventCategory(slot.event) === category) continue;
      const others = highlights.filter((h) => h !== slot);
      const pick = pickComparableAlternative(slot, [...others, ...previous], pool, usedIds);
      if (!pick) continue;
      usedIds.add(pick.id);
      previous.push(pick.highlight);
      alternatives.push({ replaces: slot.event.id, highlight: pick.highlight });
    }
  }
  return alternatives;
}
