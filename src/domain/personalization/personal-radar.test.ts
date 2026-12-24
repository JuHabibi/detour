import { describe, expect, it } from "vitest";
import { personalizeRadar, preferredRadarCategory } from "./personal-radar";
import type { DetourCategory } from "@/domain/events/classify-event-category";

const music = (id: string) => ({ id, category: "Musique" as const });
const favorites = (...categories: (DetourCategory | null)[]) =>
  categories.map((category, i) => ({ id: String(i), category }));

describe("Radar personnel", () => {
  it("attend trois événements distincts et une majorité stricte", () => {
    expect(preferredRadarCategory([])).toBeNull();
    expect(preferredRadarCategory([music("x"), music("x"), music("y")])).toBeNull();
    expect(preferredRadarCategory(favorites("Autre", "Autre", "Autre", null))).toBeNull();
    const mix = favorites("Atelier", "Atelier", "Musique", "Atelier", "Visite");
    expect(preferredRadarCategory(mix)).toBe("Atelier");
    expect(preferredRadarCategory([...mix, music("z")])).toBeNull();
  });

  const published = Array.from({ length: 10 }, (_, i) => ({
    id: String(i + 1), category: "Spectacle",
  }));
  const options = [
    { replaces: "9", event: music("concert") },
    { replaces: "10", event: music("jazz") },
    { replaces: "9", event: { id: "expo", category: "Exposition" } },
  ];

  it("garde le Radar public sans signal ou sans alternative", () => {
    expect(personalizeRadar(published, options, null)).toBe(published);
    expect(personalizeRadar(published, [], { category: "Musique", ids: new Set() })).toBe(published);
    expect(personalizeRadar(published, options, { category: "Visite", ids: new Set() })).toEqual(published);
  });

  it("préserve les huit premiers choix et ne pousse jamais un favori", () => {
    const snapshot = { category: "Musique" as const, ids: new Set(["concert"]) };
    const result = personalizeRadar(published, [
      ...options, { replaces: "1", event: music("intrus") },
    ], snapshot);
    expect(result).toEqual([...published.slice(0, 9), music("jazz")]);
    expect(published[9].id).toBe("10");
    expect(personalizeRadar(published, options, { ...snapshot, ids: new Set() }))
      .toEqual([...published.slice(0, 8), music("concert"), music("jazz")]);
  });
});
