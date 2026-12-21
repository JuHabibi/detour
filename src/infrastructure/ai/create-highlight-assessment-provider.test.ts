import { describe, expect, it } from "vitest";
import { createHighlightAssessmentProvider } from "@/infrastructure/ai/create-highlight-assessment-provider";
import { NoopHighlightAssessmentProvider } from "@/infrastructure/ai/noop-highlight-assessment.provider";
import type { DetourEvent } from "@/domain/events/event";

function event(id: string, title = "Titre"): DetourEvent {
  return {
    id,
    title,
    description: null,
    imageUrl: null,
    startAt: "2026-09-12T20:00:00+02:00",
    endAt: null,
    venue: null,
    city: "Orléans",
    latitude: null,
    longitude: null,
    category: "Spectacle",
    genre: null,
    conditions: null,
    source: null,
    sourceUrl: null,
    registrationUrl: null,
    relevance: "culture",
  };
}

describe("createHighlightAssessmentProvider", () => {
  it("respecte le modèle explicite et utilise Luna si la variable est vide", () => {
    const provider = (model: string) => createHighlightAssessmentProvider({
      DETOUR_AI_API_KEY: "test",
      DETOUR_AI_MODEL: model,
    });
    expect(provider("  ").cacheContext.model).toBe("gpt-6-luna");
    expect(provider(" gpt-4o-mini ").cacheContext.model).toBe("gpt-4o-mini");
  });

  it("fallback sans clé API → noop", () => {
    const provider = createHighlightAssessmentProvider({});
    expect(provider).toBeInstanceOf(NoopHighlightAssessmentProvider);
  });

  it("provider indisponible / noop renvoie []", async () => {
    const provider = new NoopHighlightAssessmentProvider();
    await expect(provider.assess([event("a")])).resolves.toEqual([]);
  });
});
