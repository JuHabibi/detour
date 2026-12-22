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
  it("retrouve les séances du dimanche sans modifier la carte de la grille", () => {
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
      ["a", "c"],
    ]);
    const sunday = days[1].events[0];
    expect(sunday.sessionCount).toBe(1);
    expect(sunday.event).toMatchObject({
      date: "2026-12-27",
      dateLabel: expect.stringContaining("Dimanche 27 décembre"),
      startAt: first.occurrences[1].startAt,
      time: "15h00",
    });
    expect(sunday.event.occurrences).toBe(first.occurrences);
    expect(first.date).toBe("2026-12-26");
  });

  it("ordonne les jours et les heures, une ligne par sortie et par jour de Paris", () => {
    const slots = [
      { startAt: "2026-12-28T15:00Z", endAt: "2026-12-28T17:00Z", allDay: false },
      { startAt: "2026-12-26T23:30Z", endAt: "2026-12-27T01:30Z", allDay: false },
      { startAt: "2026-12-27T14:00Z", endAt: "2026-12-27T16:00Z", allDay: false },
    ];
    const days = groupExplorerDays([
      { ...event, occurrences: slots },
      { ...event, id: "b", date: "2026-12-28", startAt: "2026-12-28T10:00Z" },
    ]);
    expect(days.map((day) => day.key)).toEqual(["2026-12-27", "2026-12-28"]);
    expect(days[0].events).toMatchObject([{ sessionCount: 2, event: { time: "00h30" } }]);
    expect(days[1].events.map(({ event }) => event.id)).toEqual(["b", "a"]);
  });

  it("distingue la fin exclusive à minuit à Paris, une plage et une date inconnue", () => {
    const days = groupExplorerDays([
      { ...event, allDay: true, endAt: "2026-12-26T23:00:00Z" },
      { ...event, id: "b", allDay: true, endAt: "2026-12-28T23:00:00Z" },
      { ...event, id: "c", date: "" },
    ]);
    expect(days.map((d) => d.label)).toEqual([
      "Sur plusieurs jours",
      "Samedi 26 décembre 2026",
      "Dates à confirmer",
    ]);
  });
});
