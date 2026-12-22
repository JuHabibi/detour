import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/_server/get-account-auth-state", () => ({
  getAccountAuthState: vi.fn(),
}));

vi.mock("@/application/calendar/get-event-calendar", () => ({
  getEventCalendarForId: vi.fn(),
}));

import { getAccountAuthState } from "@/app/_server/get-account-auth-state";
import { getEventCalendarForId } from "@/application/calendar/get-event-calendar";
import { calendarSessionKey, eventCalendarPath } from "@/domain/calendar/build-event-calendar";
import { GET } from "@/app/api/events/[eventId]/calendar/route";

describe("GET /api/events/[eventId]/calendar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAccountAuthState).mockResolvedValue({
      status: "authenticated",
      user: { id: "1", name: "Test", email: "test@example.com" },
    });
  });

  it("404 si event absent", async () => {
    vi.mocked(getEventCalendarForId).mockResolvedValue(null);
    const res = await GET(new Request("http://localhost/api/events/x/calendar"), {
      params: Promise.resolve({ eventId: "missing" }),
    });
    expect(res.status).toBe(404);
    expect(getEventCalendarForId).toHaveBeenCalledWith("missing");
  });

  it("exporte la série sans cache pour un compte vérifié", async () => {
    vi.mocked(getEventCalendarForId).mockResolvedValue({
      ics: "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n",
      filename: "detour-concert-jazz.ics",
    });

    const res = await GET(new Request("http://localhost/api/events/openagenda%3A1/calendar"), {
      params: Promise.resolve({ eventId: "openagenda%3A1" }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Content-Type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("Content-Disposition")).toContain(
      'filename="detour-concert-jazz.ics"',
    );
    expect(await res.text()).toContain("BEGIN:VCALENDAR");
    expect(getEventCalendarForId).toHaveBeenCalledWith("openagenda:1");
  });

  it("eventId vide → 404", async () => {
    const res = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ eventId: "   " }),
    });
    expect(res.status).toBe(404);
    expect(getEventCalendarForId).not.toHaveBeenCalled();
  });

  const session = {
    startAt: "2027-01-03T17:00:00Z",
    endAt: "2027-01-03T19:00:00Z",
    allDay: false,
  };
  const path = eventCalendarPath("openagenda:1", session);
  const context = { params: Promise.resolve({ eventId: "openagenda%3A1" }) };

  it.each([eventCalendarPath("openagenda:1"), path, path + "&session=abc"])(
    "refuse l’accès direct sans compte vérifié avant toute lecture de l’événement (%s)",
    async (url) => {
      vi.mocked(getAccountAuthState).mockResolvedValue({ status: "unauthenticated" });
      const response = await GET(new Request("http://localhost" + url), context);
      expect(response.status).toBe(401);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      expect(response.headers.has("Content-Disposition")).toBe(false);
      expect(getEventCalendarForId).not.toHaveBeenCalled();
    },
  );

  it("transmet une seule séance sans cache pour un compte vérifié", async () => {
    vi.mocked(getEventCalendarForId).mockResolvedValue({
      ics: "BEGIN:VCALENDAR",
      filename: "concert.ics",
    });
    const response = await GET(new Request("http://localhost" + path), context);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(getEventCalendarForId).toHaveBeenCalledWith("openagenda:1", {
      session: calendarSessionKey(session),
    });
  });

  it("refuse avant la lecture SQL les paramètres vides, mal formés ou répétés", async () => {
    for (const query of [
      "session",
      "session=abc",
      "session=1.2.3",
      "session=1.2.0&session=1.2.0",
    ]) {
      const response = await GET(new Request("http://localhost/calendar?" + query), context);
      expect(response.status).toBe(400);
    }
    expect(getEventCalendarForId).not.toHaveBeenCalled();
  });

  it("ne propose aucun fichier si la séance a disparu", async () => {
    vi.mocked(getEventCalendarForId).mockResolvedValue(null);
    const response = await GET(new Request("http://localhost" + path), context);
    expect(response.status).toBe(404);
    expect(response.headers.has("Content-Disposition")).toBe(false);
    expect(await response.text()).toContain("séance est indisponible");
  });
});
