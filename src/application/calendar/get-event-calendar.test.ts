import { describe, expect, it, vi } from "vitest";

vi.mock("@/infrastructure/db/event.repository", () => ({
  getEventRecordById: vi.fn(),
}));

import { getEventCalendarForId } from "@/application/calendar/get-event-calendar";
import { getEventRecordById } from "@/infrastructure/db/event.repository";
import { calendarSessionKey } from "@/domain/calendar/build-event-calendar";
import type { DetourEvent } from "@/domain/events/event";

const event: DetourEvent = {
  id: "openagenda:1",
  title: "Concert jazz",
  description: null,
  imageUrl: null,
  startAt: "2026-10-12T18:00:00.000Z",
  endAt: null,
  venue: null,
  city: null,
  latitude: null,
  longitude: null,
  category: null,
  genre: null,
  conditions: null,
  source: null,
  sourceUrl: null,
  registrationUrl: null,
};

describe("getEventCalendarForId", () => {
  it("null si event absent", async () => {
    vi.mocked(getEventRecordById).mockResolvedValue(null);
    await expect(getEventCalendarForId("missing")).resolves.toBeNull();
  });

  it("construit ICS + filename depuis la DB", async () => {
    vi.mocked(getEventRecordById).mockResolvedValue({ event, isActive: true });

    const payload = await getEventCalendarForId("openagenda:1", {
      now: new Date("2026-09-16T12:00:00.000Z"),
    });
    expect(payload?.filename).toBe("detour-concert-jazz.ics");
    expect(payload?.ics).toContain("UID:openagenda:1@detour");
    expect(getEventRecordById).toHaveBeenCalledWith("openagenda:1");
  });

  const now = new Date("2026-10-12T12:00:00Z");
  const past = { startAt: "2026-10-12T10:00:00Z", endAt: now.toISOString(), allDay: false };
  const first = {
    startAt: "2026-10-12T19:00:00Z",
    endAt: "2026-10-12T21:00:00Z",
    allDay: false,
  };
  const second = {
    startAt: "2026-10-24T22:00:00Z",
    endAt: "2026-10-25T23:00:00Z",
    allDay: true,
  };

  it("exporte exactement la séance choisie avec le même UID que dans la série", async () => {
    vi.mocked(getEventRecordById).mockResolvedValue({
      event: { ...event, occurrences: [past, first, second] },
      isActive: true,
    });
    const all = await getEventCalendarForId(event.id, { now });
    const selected = await getEventCalendarForId(event.id, {
      now,
      session: calendarSessionKey(second),
    });
    expect(all?.ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(selected?.ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(selected?.ics).toContain("DTSTART;VALUE=DATE:20261025");
    expect(selected?.ics).toContain("DTEND;VALUE=DATE:20261026");
    expect(selected?.ics).not.toContain("DTSTART:20261012");
    for (const result of [all, selected]) {
      expect(result?.ics).toContain(`UID:${event.id}:${second.startAt}@detour`);
    }
  });

  it("départage deux séances de même début grâce à la fin, même après réordonnancement", async () => {
    const longer = { ...first, endAt: "2026-10-12T22:00:00Z" };
    vi.mocked(getEventRecordById).mockResolvedValue({
      event: { ...event, occurrences: [longer, first] },
      isActive: true,
    });
    const result = await getEventCalendarForId(event.id, {
      now,
      session: calendarSessionKey({ ...first, startAt: "2026-10-12T21:00:00+02:00" }),
    });
    expect(result?.ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(result?.ics).toContain("DTEND:20261012T210000Z");
  });

  it("ne bascule jamais sur la série si la séance est invalide, périmée ou retirée", async () => {
    for (const [occurrences, session, isActive] of [
      [[first, second], "", true],
      [[past, first], calendarSessionKey(past), true],
      [[first], calendarSessionKey(second), true],
      [[first, second], calendarSessionKey({ ...first, allDay: true }), true],
      [[first, first], calendarSessionKey(first), true],
      [[first], calendarSessionKey(first), false],
      [[], calendarSessionKey(first), true],
      [undefined, calendarSessionKey(first), true],
    ] as const) {
      vi.mocked(getEventRecordById).mockResolvedValue({
        event: { ...event, occurrences: occurrences && [...occurrences] },
        isActive,
      });
      expect(await getEventCalendarForId(event.id, { now, session })).toBeNull();
    }
  });
});
