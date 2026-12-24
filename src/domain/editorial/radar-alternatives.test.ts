import { describe, expect, it } from "vitest";
import type { DetourEvent } from "@/domain/events/event";
import { buildRadarAlternatives } from "./radar-alternatives";
import type { AiHighlightAssessment } from "./highlight-assessment";
import type { EventHighlight } from "./select-detour-highlights";
import { selectAiDetourHighlights } from "./select-ai-detour-highlights";

const now = new Date("2026-11-01T10:00:00Z");
function candidate(id: string, extra: Partial<DetourEvent> = {}): EventHighlight {
  return {
    reasons: [], score: 0, planningScore: 0,
    event: {
      id, title: "Rendez-vous culturel " + id, category: "Musique",
      startAt: "2027-01-15T20:00:00Z", endAt: null, city: "Ville " + id,
      venue: "Lieu " + id, relevance: "culture", source: null, sourceUrl: null,
      description: "Présentation de cette proposition artistique et de son univers par les artistes sur scène.", imageUrl: null, latitude: null, longitude: null,
      genre: null, registrationUrl: null, conditions: null, ...extra,
    },
  };
}
function assessment({ event }: EventHighlight): AiHighlightAssessment {
  return {
    eventId: event.id, appeal: 4, localRarity: 3, planningNeed: 3,
    missRisk: 3, likelyDemand: 3, confidence: 0.9, reasons: ["Création en résidence."],
  };
}

const top = Array.from({ length: 10 }, (_, i) => candidate(String(i + 1), { category: "Spectacle" }));
const published = selectAiDetourHighlights(top, top.map(assessment));

describe("Alternatives éditoriales du Radar", () => {
  it("propose d'autres événements évalués, y compris dans la même catégorie, sans changer le top public", () => {
    const pool = [...top, candidate("a"), candidate("b"), candidate("c"), candidate("d", { category: "Spectacle" })];
    const scores = pool.map(assessment);
    const original = selectAiDetourHighlights(pool, scores);
    const reserve = buildRadarAlternatives(original, pool, scores, now);
    expect(reserve.map(r => r.highlight.event.id)).toEqual(["a", "b", "c", "d"]);
    expect(reserve[0].replaces).toEqual(["9", "10"]);
    expect(reserve[0].highlight.aiSelection?.aiReasons).toEqual(scores[10].reasons);
    expect(original).toEqual(published);
  });

  it("exclut doublons, complet, hors sujet, non évalué et séance courante à 30 jours", () => {
    const pool = [
      candidate("copy", { title: top[0].event.title, venue: top[0].event.venue }),
      candidate("sold", { availabilityStatus: "sold_out" }),
      candidate("online", { availabilityStatus: "sold_out_online" }),
      candidate("other", { relevance: "out_of_scope" }),
      candidate("soon", { startAt: "2026-12-01T10:00:00Z" }),
      candidate("later", { sourceDates: { startAt: "2026-10-01T10:00:00Z", endAt: null } }),
      candidate("short", { description: "Salle polyvalente à 20h" }),
      candidate("unknown"),
    ];
    const reserve = buildRadarAlternatives(published, pool, pool.slice(0, -1).map(assessment), now);
    expect(reserve.map((option) => option.highlight.event.id)).toEqual(["later"]);
  });

  it("n'abaisse pas la qualité pour remplir les deux places", () => {
    const pool = [candidate("low"), candidate("weak")];
    const scores = pool.map(assessment);
    scores[0].planningNeed = 1;
    scores[1].appeal = 0;
    expect(buildRadarAlternatives(published, pool, scores, now)).toEqual([]);
    expect(buildRadarAlternatives(published, pool, [], now)).toEqual([]);
    expect(buildRadarAlternatives(published.slice(0, 8), pool, pool.map(assessment), now)).toEqual([]);
  });

  it("maintient les plafonds de lieu et de ville, même si les deux alternatives sont utilisées", () => {
    const pool = [candidate("a", { venue: "Lieu 1" }), candidate("b", { venue: "Lieu 1" })];
    const reserve = buildRadarAlternatives(published, pool, pool.map(assessment), now);
    expect(reserve.map(r => r.conflicts)).toEqual([["b"], ["a"]]);
    const local = published.map((h, i) => i < 3 ? candidate("city" + i, { city: "Orléans" }) : h);
    const sameCity = [candidate("also", { city: "Orléans" })];
    expect(buildRadarAlternatives(local, sameCity, sameCity.map(assessment), now)).toEqual([]);
  });
});
