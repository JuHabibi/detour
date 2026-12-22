import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calendarSessionKey, eventCalendarPath } from "@/domain/calendar/build-event-calendar";
import { EventSchedule } from "./EventSchedule";

describe("EventSchedule", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-02T10:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("montre séparément les vraies dates et heures Paris, sans les séances passées", () => {
    const html = renderToStaticMarkup(
      createElement(EventSchedule, {
        canExportCalendar: true,
        event: {
          id: "openagenda:1",
          startAt: "2026-11-14T19:00:00Z",
          occurrences: [
            {
              startAt: "2026-10-02T19:00:00Z",
              endAt: "2026-10-02T21:00:00Z",
              allDay: false,
            },
            {
              startAt: "2026-11-14T19:00:00Z",
              endAt: "2026-11-14T21:00:00Z",
              allDay: false,
            },
            {
              startAt: "2026-11-27T19:00:00Z",
              endAt: "2026-11-27T21:00:00Z",
              allDay: false,
            },
          ],
        },
      }),
    );
    expect(html).toContain("Voir les 2 séances");
    expect(html).toContain("20:00");
    expect(html.match(/type="radio"/g)).toHaveLength(2);
    expect(html).toContain('action="/api/events/openagenda%3A1/calendar"');
    expect(html).toContain("Ajouter cette séance à mon agenda");
    expect(html).toContain("Ajouter toutes les séances à venir");
    expect(html).toContain('dateTime="2026-11-27T19:00:00Z"');
    expect(html).not.toContain("2026-10-02");
    expect(html).not.toContain("Du 14 au 27");
  });

  const first = {
    startAt: "2026-11-14T19:00:00Z",
    endAt: "2026-11-14T21:00:00Z",
    allDay: false,
  };
  const last = {
    startAt: "2026-11-27T23:00:00Z",
    endAt: "2026-11-28T23:00:00Z",
    allDay: true,
  };

  it.each([
    { occurrences: [first] },
    { occurrences: [first, last] },
  ])("invite à se connecter sans exposer de lien ICS (%#)", ({ occurrences }) => {
    const event = { id: "openagenda:1", occurrences };
    const html = renderToStaticMarkup(<EventSchedule event={event} />);
    expect(html).toContain("/account/signup?next=%2Fevenements%2Fopenagenda%253A1");
    expect(html).toContain("/account/login?next=%2Fevenements%2Fopenagenda%253A1");
    expect(html).not.toContain("/calendar");
    expect(html).not.toContain('type="radio"');
    expect(html).not.toContain("pendingFavorite");
  });

  it("affiche les dates sans invitation ni export pendant la vérification du compte", () => {
    const event = { id: "x", occurrences: [first, last] };
    const html = renderToStaticMarkup(<EventSchedule event={event} canExportCalendar={null} />);
    expect(html).toContain("Voir les 2 séances");
    expect(html).not.toContain("/account/");
    expect(html).not.toContain("/calendar");
  });

  it("présélectionne la séance affichée et respecte la fin exclusive en journée entière", () => {
    const html = renderToStaticMarkup(
      <EventSchedule canExportCalendar event={{ id: "x", ...last, occurrences: [first, last] }} />,
    );
    const inputs = html.match(/<input[^>]+>/g) ?? [];
    expect(inputs).toHaveLength(2);
    expect(inputs[0]).not.toContain("checked");
    expect(inputs[1]).toContain("checked");
    expect(inputs[1]).toContain(`value="${calendarSessionKey(last)}"`);
    expect(html).toContain("28 nov.");
    expect(html).not.toContain("29 nov.");
  });

  it("cible la seule séance dans une liste filtrée et ne propose rien une fois terminée", () => {
    const event = { id: "x", occurrences: [first] };
    const html = renderToStaticMarkup(<EventSchedule canExportCalendar event={event} />);
    expect(html).toContain(`href="${eventCalendarPath("x", first)}"`);
    expect(html).not.toContain("<form");
    vi.setSystemTime(new Date(first.endAt));
    expect(renderToStaticMarkup(<EventSchedule canExportCalendar event={event} />)).toBe("");
  });

  it("conserve les deux dates d’une séance nocturne", () => {
    const night = { ...first, endAt: "2026-11-15T00:30:00Z" };
    const html = renderToStaticMarkup(
      <EventSchedule event={{ id: "x", occurrences: [night, last] }} />,
    );
    expect(html).toContain("14 nov.");
    expect(html).toContain("15 nov.");
    expect(html).toContain("01:30");
  });

  it("n’invente pas une liste pour un calendrier inconnu ou vide", () => {
    expect(renderToStaticMarkup(createElement(EventSchedule, { event: { id: "x" } }))).toBe(
      "",
    );
    expect(
      renderToStaticMarkup(
        createElement(EventSchedule, { event: { id: "x", occurrences: [] } }),
      ),
    ).toBe("");
  });
});
