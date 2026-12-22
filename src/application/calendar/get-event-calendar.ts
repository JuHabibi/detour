import {
  buildEventCalendar,
  calendarSessionKey,
  hasCalendarDates,
  eventCalendarFilename,
  type BuildEventCalendarOptions,
} from "@/domain/calendar/build-event-calendar";
import { getEventRecordById } from "@/infrastructure/db/event.repository";

export type EventCalendarPayload = {
  ics: string;
  filename: string;
};

/**
 * Charge un événement par id (source de vérité serveur) et construit l’ICS.
 * null si absent.
 */
export async function getEventCalendarForId(
  eventId: string,
  options?: BuildEventCalendarOptions & { session?: string },
): Promise<EventCalendarPayload | null> {
  const record = await getEventRecordById(eventId);
  if (!record) return null;
  const { event } = record;
  const now = options?.now ?? new Date();
  const session = options?.session;
  let calendarEvent = event;
  if (session !== undefined) {
    // Une séance déplacée ou retirée ne doit jamais déclencher l'export complet.
    const matches = event.occurrences?.filter((o) => calendarSessionKey(o) === session);
    if (!record.isActive || matches?.length !== 1) return null;
    calendarEvent = { ...event, occurrences: matches };
  }
  if (!hasCalendarDates(calendarEvent, now)) return null;
  return {
    ics: buildEventCalendar(calendarEvent, { now }),
    filename: eventCalendarFilename(event.title),
  };
}
