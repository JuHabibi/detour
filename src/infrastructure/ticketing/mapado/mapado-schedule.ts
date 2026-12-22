import type { ScheduleCheck } from "@/application/event-sync/sync-types";
import type { DetourEvent } from "@/domain/events/event";
import { parisCalendarDaysBetween } from "@/domain/time/paris-calendar-days";
import { getParisCivil } from "@/domain/time/when-filter";
import type { MapadoCatalogEntry } from "./mapado-portal-catalog";
import type { MapadoTenantConfig } from "./mapado-tenant";
import { normalizeMapadoMatchText as normalize } from "./mapado-title-normalize";

/** Le titre doit être identique hors suffixes éditoriaux et ville du portail.
 * Ne jamais employer le rapprochement partiel permis pour les disponibilités. */
function titleKey(title: string, city: string) {
  const clean = normalize(title);
  const suffix = " a " + city;
  return clean.endsWith(suffix) ? clean.slice(0, -suffix.length) : clean;
}

function registrationEvidence(
  registration: string | null,
  tenant: MapadoTenantConfig,
  entry: MapadoCatalogEntry,
) {
  if (!registration || !URL.canParse(registration)) return null;
  const url = new URL(registration);
  if (!["http:", "https:"].includes(url.protocol)) return null;
  if (url.origin === new URL(entry.eventUrl).origin) {
    if (url.pathname === entry.path) return "direct";
    return url.pathname === "/" ? "portal" : null;
  }
  const link = (url.hostname.replace(/^www\./, "") + url.pathname).replace(/\/$/, "");
  return tenant.registrationHints.includes(link) ? "portal" : null;
}

/** La billetterie n'indique pas la fin. Conserver la durée d'une séance
 * explicite et cohérente, jamais celle d'une plage ou d'une série. */
function singleDuration(event: DetourEvent) {
  const [slot] = event.occurrences ?? [];
  if (
    !slot || event.occurrences?.length !== 1 || event.allDay ||
    slot.allDay || !event.endAt
  ) return null;
  const start = Date.parse(event.startAt);
  const end = Date.parse(event.endAt);
  if (Date.parse(slot.startAt) !== start || Date.parse(slot.endAt) !== end) return null;
  const duration = end - start;
  return duration > 0 && duration < 86_400_000 ? duration : null;
}

export function reconcileMapadoSchedules(
  events: DetourEvent[],
  tenant: MapadoTenantConfig,
  catalog: MapadoCatalogEntry[],
) {
  const checks: ScheduleCheck[] = [];
  const candidates = events.filter((event) => tenant.cityHints.includes(normalize(event.city)));
  const byTitle = new Map<string, number>();
  for (const event of candidates) {
    const key = titleKey(event.title, normalize(event.city));
    byTitle.set(key, (byTitle.get(key) ?? 0) + 1);
  }

  const reconciled = events.map((event) => {
    const city = normalize(event.city);
    if (!city || !tenant.cityHints.includes(city)) return event;
    const key = titleKey(event.title, city);
    if (!key) return event;
    const hits = catalog.filter((entry) => titleKey(entry.title, city) === key);
    if (!hits.length) return event;
    const original = { eventId: event.id, sourceStart: event.startAt };
    if (hits.length !== 1 || byTitle.get(key) !== 1) {
      checks.push({ ...original, reason: "ambiguous" });
      return event;
    }
    const entry = hits[0];
    const schedule = entry.schedule;
    const start = Date.parse(event.startAt);
    if (schedule && Date.parse(schedule.startAt) === start) return event;
    const details = { ...original, ticketingStart: schedule?.startAt };
    const duration = singleDuration(event);
    if (duration === null) {
      checks.push({ ...details, reason: "inconsistent_schedule" });
      return event;
    }
    const evidence = registrationEvidence(event.registrationUrl, tenant, entry);
    if (
      !schedule || !evidence || !event.venue ||
      normalize(event.venue) !== normalize(schedule.venue) ||
      (schedule.city && normalize(schedule.city) !== city)
    ) {
      checks.push({ ...details, reason: "unverified" });
      return event;
    }

    // Un lien vers le portail seul ne prouve pas l'identité d'une séance.
    // Exiger un titre composé et un jour voisin à la même heure locale.
    const confirmed = Date.parse(schedule.startAt);
    if (evidence !== "direct") {
      const source = getParisCivil(new Date(start));
      const target = getParisCivil(new Date(confirmed));
      const days = parisCalendarDaysBetween(event.startAt, schedule.startAt);
      if (
        !key.includes(" ") || Math.abs(days ?? 0) !== 1 ||
        source.hour !== target.hour || source.minute !== target.minute
      ) {
        checks.push({ ...details, reason: "unverified" });
        return event;
      }
    }
    checks.push({ ...details, reason: "corrected" });
    const dates = { startAt: schedule.startAt, endAt: new Date(confirmed + duration).toISOString() };
    return {
      ...event,
      ...dates,
      occurrences: [{ ...dates, allDay: false }],
      registrationUrl: entry.eventUrl,
    };
  });
  return { events: reconciled, checks };
}
