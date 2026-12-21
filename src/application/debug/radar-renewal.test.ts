import { describe, expect, it } from "vitest";
import {
  buildRadarRenewalAudit,
  formatRadarRenewalAudit,
  type RadarExposure,
} from "./radar-renewal";

function audit(editions: Record<string, string[]>, asOf = "2026-12-28") {
  const firstSeen = new Map<string, string>();
  const rows: RadarExposure[] = [];
  for (const [day, ids] of Object.entries(editions).sort()) {
    ids.forEach((eventId, index) => {
      if (!firstSeen.has(eventId)) firstSeen.set(eventId, day);
      rows.push({
        day,
        eventId,
        title: null,
        firstSeenDay: firstSeen.get(eventId)!,
        position: index + 1,
      });
    });
  }
  return buildRadarRenewalAudit(rows.reverse(), asOf);
}

describe("Renouvellement du Radar", () => {
  it("affiche l'absence de données et distingue le relevé initial d'une rotation", () => {
    expect(formatRadarRenewalAudit(audit({}))).toContain("Aucun relevé");
    const initial = audit({ "2026-12-21": Array.from({ length: 10 }, (_, i) => String(i)) });
    expect(initial.latestDay).toBe("2026-12-21");
    expect(initial.windows.map((w) => w.days)).toEqual([7, 14, 30]);
    for (const w of initial.windows) {
      expect(w).toMatchObject({
        uniqueEvents: 10,
        observedDays: 1,
        returns: null,
        comparison: null,
      });
    }
    const text = formatRadarRenewalAudit(initial);
    expect(text).toContain("Aucun relevé plus récent au 2026-12-28");
    expect(text).not.toContain("%");
  });

  it("distingue la composition du podium de l'ordre des trois mêmes événements", () => {
    const [week] = audit({
      "2026-12-21": ["a", "b", "c", "d"],
      "2026-12-28": ["c", "b", "a", "d"],
    }).windows;
    expect(week.comparison).toMatchObject({
      renewalRate: 0,
      arrivals: [],
      retainedTop3: 3,
      sameLead: false,
    });
    expect(week.observedDays).toBe(1);
    expect(week.missingDays).toHaveLength(6);
    expect(week.returns).toBeNull();
  });

  it("compte les entrées par rapport à la sélection actuelle, y compris si sa taille change", () => {
    const [week] = audit({
      "2026-12-19": ["a"],
      "2026-12-21": ["b", "c"],
      "2026-12-22": ["b", "a", "d"],
      "2026-12-27": ["b", "d"],
      "2026-12-28": ["b", "a", "d"],
    }).windows;
    expect(week.comparison).toMatchObject({
      renewalRate: 2 / 3,
      retainedTop3: 1,
      top3Size: 3,
      sameLead: true,
      arrivals: [
        { eventId: "a", kind: "returning" },
        { eventId: "d", kind: "first_observed" },
      ],
    });
    expect(week).toMatchObject({ uniqueEvents: 3, comparablePairs: 2, returns: 2 });
    expect(week.events.find((e) => e.eventId === "a")).toMatchObject({
      days: 2,
      returnDays: ["2026-12-22", "2026-12-28"],
    });
  });

  it("ne remplace pas un jour absent par la date voisine et ne déduit aucun retour du trou", () => {
    const [week] = audit({
      "2026-12-20": ["a"],
      "2026-12-22": ["b"],
      "2026-12-23": ["b"],
      "2026-12-28": ["a"],
    }).windows;
    expect(week).toMatchObject({
      comparison: null,
      observedDays: 3,
      comparablePairs: 1,
      returns: 0,
    });
  });

  it("mesure les présences et les rangs dans la fenêtre exacte, sans inclure le point de référence", () => {
    const editions: Record<string, string[]> = {};
    for (let i = 1; i <= 31; i++) {
      editions[`2026-10-${String(i).padStart(2, "0")}`] = ["a", "b", "c", "d"];
    }
    editions["2026-10-31"] = ["d", "b", "c", "a"];
    const { windows } = audit(editions, "2026-10-31");
    for (const w of windows) {
      expect(w.observedDays).toBe(w.days);
      expect(w.missingDays).toEqual([]);
      expect(w.comparison).toMatchObject({ renewalRate: 0, retainedTop3: 2 });
      expect(w.events.find((e) => e.eventId === "a")).toMatchObject({
        days: w.days,
        top3Days: w.days - 1,
        leadDays: w.days - 1,
      });
    }
  });
});
