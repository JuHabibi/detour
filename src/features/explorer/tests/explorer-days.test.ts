import { describe, expect, it } from "vitest";
import type { EventItem } from "@/data/types";
import { groupExplorerDays } from "../explorer-days";

const event: EventItem = {
  id: "a",
  title: "Stage",
  category: "Atelier",
  genre: "",
  venue: null,
  city: null,
  date: "2026-12-26",
  dateLabel: "Samedi 26 décembre",
};

describe("regroupement par jour dans Explorer", () => {
  it("conserve l’ordre et la date projetée de chaque carte, même avec plusieurs séances", () => {
    const first = {
      ...event,
      occurrences: [
        {
          startAt: "2026-12-26T14:00Z",
          endAt: "2026-12-26T16:00Z",
          allDay: false,
        },
        {
          startAt: "2026-12-27T14:00Z",
          endAt: "2026-12-27T16:00Z",
          allDay: false,
        },
      ],
    };
    const days = groupExplorerDays([
      first,
      { ...event, id: "b" },
      { ...event, id: "c", date: "2026-12-27" },
    ]);
    expect(days.map((d) => d.label)).toEqual([
      "Samedi 26 décembre 2026",
      "Dimanche 27 décembre 2026",
    ]);
    expect(days.map((d) => d.events.map((e) => e.event.id))).toEqual([
      ["a", "b"],
      ["c"],
    ]);
  });

  it("distingue la fin exclusive à minuit à Paris, une plage et une date inconnue", () => {
    const days = groupExplorerDays([
      { ...event, allDay: true, endAt: "2026-12-26T23:00:00Z" },
      { ...event, id: "b", allDay: true, endAt: "2026-12-28T23:00:00Z" },
      { ...event, id: "c", date: "" },
    ]);
    expect(days.map((d) => d.label)).toEqual([
      "Samedi 26 décembre 2026",
      "Sur plusieurs jours",
      "Dates à confirmer",
    ]);
  });
});
