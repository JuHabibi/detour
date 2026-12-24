import { describe, expect, it } from "vitest";
import { personalizeRadar, rankRadarMatches } from "./personal-radar";

const item = (id: string) => ({ id, category: "Musique" });
const published = Array.from({ length: 10 }, (_, i) => item(String(i + 1)));
const slots = ["9", "10"];
const option = (id: string, conflicts: string[] = []) => ({ replaces: slots, conflicts, event: item(id) });
const row = (id: string, a: number, b: number, coverage = 3) => ({ id, coverage, nearest: [a, b] });
const base = [row("9", 0.34, 0.26), row("10", 0.39, 0.33)];

describe("Radar personnel", () => {
  it("la même catégorie ne suffit pas, même quand tous les candidats sont des concerts", () => {
    const options = [option("chanson"), option("funk")];
    const matches = rankRadarMatches([...base, row("chanson", 0.4, 0.31), row("funk", 0.72, 0.63)], slots);
    expect(matches.map(m => m.id)).toEqual(["funk", "funk"]);
    const result = personalizeRadar(published, options, { matches, ids: new Set() });
    expect(result).toEqual([...published.slice(0, 8), item("funk"), item("10")]);
    expect(published[8].id).toBe("9");
  });

  it("exige trois favoris exploitables, deux voisins proches et un gain sur la carte sortante", () => {
    expect(rankRadarMatches([...base, row("weak", 0.54, 0.5), row("lone", 0.99, 0.25),
      row("two", 0.9, 0.8, 2), row("invalid", NaN, 0.9)], slots)).toEqual([]);
    expect(rankRadarMatches([row("9", 0.7, 0.6), row("x", 0.73, 0.61)], slots)).toEqual([]);
    expect(rankRadarMatches([row("x", 0.99, 0.98)], slots)).toEqual([]);
  });

  it("préserve le haut du Radar, les exclusions éditoriales et les favoris", () => {
    const options = [option("a"), option("b", ["a"]), option("c"), option("d")];
    const matches = rankRadarMatches([...base, row("c", 1, 0.97), row("d", 0.62, 0.6),
      row("a", 0.9, 0.8), row("b", 0.8, 0.7)], slots);
    matches.unshift({ id: "c", replaces: "1" }, { id: "d", replaces: "1" });
    expect(personalizeRadar(published, options, null)).toBe(published);
    expect(personalizeRadar(published, options, { matches, ids: new Set(["c"]) }))
      .toEqual([...published.slice(0, 8), item("a"), item("d")]);
  });
});
