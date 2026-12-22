import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { EventItem } from "@/data/types";

vi.mock("next/image", () => ({
  default: function MockImage(props: {
    alt?: string;
    src?: string | { src: string };
  }) {
    const src =
      typeof props.src === "string" ? props.src : (props.src?.src ?? "");
    return createElement("img", { alt: props.alt ?? "", src });
  },
}));

import { ExplorerEventCard } from "@/features/explorer/components/ExplorerEventCard";

function explorerEvent(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: "evt-1",
    title: "Concert OpenAgenda",
    category: "Musique",
    genre: "Concert",
    venue: "Scène nationale",
    city: "Orléans",
    date: "2026-10-12",
    dateLabel: "dim. 12 oct.",
    startAt: "2026-10-12T20:00:00+02:00",
    image: "https://example.com/poster.jpg",
    distanceKm: 3.2,
    ...overrides,
  };
}

describe("ExplorerEventCard avec image", () => {
  it("affiche la ville (et la distance) quand city est défini", () => {
    const html = renderToStaticMarkup(
      createElement(ExplorerEventCard, {
        event: explorerEvent(),
      }),
    );

    expect(html).toContain("Orléans");
    expect(html).toContain("3,2");
    expect(html).toContain("lucide-map-pin");
    expect(html).toContain("lucide-calendar-clock");
    expect(html).toContain("gap-1.5");
    expect(html).toContain("gap-x-2.5");
  });

  it("garde la commune visible même avec un lieu (pas de masquage mobile)", () => {
    const html = renderToStaticMarkup(
      createElement(ExplorerEventCard, {
        event: explorerEvent(),
      }),
    );

    expect(html).toContain("Scène nationale");
    expect(html).toContain("Orléans");
    // Régression PR1 : la commune ne doit plus être dans un conteneur hidden md:block
    expect(html).not.toMatch(/hidden\s+md:block[^>]*>[\s\S]{0,160}?Orléans/);
  });

  it("n’invente pas de ville quand city est null", () => {
    const html = renderToStaticMarkup(
      createElement(ExplorerEventCard, {
        event: explorerEvent({ city: null, distanceKm: undefined }),
      }),
    );

    expect(html).not.toContain("Orléans");
  });
});

describe("Séances dans Explorer", () => {
  it("annonce les séances restantes sans compter les dates passées", () => {
    const event = explorerEvent({
      occurrences: ["2023-02-01", "2099-01-03", "2099-01-04"].map((day) => ({
        startAt: day + "T14:00:00Z",
        endAt: day + "T16:00:00Z",
        allDay: false,
      })),
    });
    for (const layout of ["grid", "list"] as const) {
      const html = renderToStaticMarkup(
        <ExplorerEventCard event={event} layout={layout} />,
      );
      expect(html).toContain("2 séances");
      expect(html).not.toContain("3 séances");
    }
  });
});
