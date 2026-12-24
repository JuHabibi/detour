import { isRadarEligibleAvailability } from "@/domain/events/event-availability";
import { MAX_RADAR_ALTERNATIVES, PERSONAL_RADAR_SLOTS } from "@/domain/personalization/personal-radar";
import type { AiHighlightAssessment } from "./highlight-assessment";
import type { EventHighlight } from "./select-detour-highlights";
import {
  AI_DETOUR_DEFAULT_LIMIT,
  buildRadarDiscoveryKey,
  pickComparableAlternative,
  wildcardSlotScore,
  type AssessedCandidate,
} from "./select-ai-detour-highlights";
import { isPlanningEligible, MIN_AI_PLANNING_VALUE } from "./select-planning-events";

/** Réserve publique classée par qualité avant toute lecture de la session. */
export function buildRadarAlternatives(
  highlights: EventHighlight[],
  shortlist: EventHighlight[],
  assessments: AiHighlightAssessment[],
  now: Date,
) {
  if (highlights.length !== AI_DETOUR_DEFAULT_LIMIT || !assessments.length) return [];
  const slots = highlights.slice(-PERSONAL_RADAR_SLOTS).filter(
    (h) => h.slot === "wildcard" && h.selectionSource === "ai",
  );
  if (!slots.length) return [];

  const published = new Set(highlights.map(h => h.event.id));
  const discoveries = new Set(highlights.map(h => buildRadarDiscoveryKey(h.event)));
  const byId = new Map(assessments.map((a) => [a.eventId, a]));
  const pool: AssessedCandidate[] = [];
  shortlist.forEach((candidate, index) => {
    const { event } = candidate;
    const assessment = byId.get(event.id);
    if (published.has(event.id) || !assessment || assessment.planningNeed < MIN_AI_PLANNING_VALUE) return;
    // Mêmes critères que la vue radar_embedding_inputs. Une fiche trop
    // courte ne doit pas prendre une place dans la réserve envoyée au client.
    if ((event.description?.trim().length ?? 0) < 80 && (event.genre?.trim().length ?? 0) < 3) return;
    if (discoveries.has(buildRadarDiscoveryKey(event))) return;
    if (!isPlanningEligible(event, now) || !isRadarEligibleAvailability(event.availabilityStatus)) return;
    pool.push({ candidate, assessment, index });
  });
  pool.sort((a, b) => wildcardSlotScore(b.assessment) - wildcardSlotScore(a.assessment));

  const fixed = highlights.filter(h => !slots.includes(h));
  const reserve: Array<{ replaces: string[]; conflicts: string[]; highlight: EventHighlight }> = [];
  for (const candidate of pool) {
    const eligible = slots.flatMap(slot => {
      const others = highlights.filter(h => h !== slot);
      const pick = pickComparableAlternative(slot, others, [candidate], published);
      return pick ? [{ slot, highlight: pick.highlight }] : [];
    });
    if (!eligible.length) continue;
    const { slot, highlight } = eligible[0];
    const conflicts: string[] = [];
    // Deux remplacements valides séparément peuvent dépasser un plafond ensemble.
    for (const other of reserve) {
      if (!pickComparableAlternative(slot, [...fixed, other.highlight], [candidate], published)) {
        conflicts.push(other.highlight.event.id);
        other.conflicts.push(highlight.event.id);
      }
    }
    reserve.push({ replaces: eligible.map(x => x.slot.event.id), conflicts, highlight });
    if (reserve.length === MAX_RADAR_ALTERNATIVES) break;
  }
  return reserve;
}
