import { withEventItemDates } from "@/application/map-detour-event-to-ui";
import type { EventItem } from "@/data/types";
import { isParisDateKey, toParisDateKey } from "@/domain/time/when-filter";

const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export type ExplorerDay = {
  key: string;
  label: string;
  date?: { weekday: string; day: string; month: string; year: string };
  events: { event: EventItem; sessionCount?: number }[];
};

function groupKey(event: EventItem) {
  if (!isParisDateKey(event.date)) return "unknown";
  if (event.endAt) {
    // Une journée entière se termine à minuit le lendemain (borne exclue).
    const end = Date.parse(event.endAt) - (event.allDay ? 1 : 0);
    if (Number.isFinite(end) && toParisDateKey(new Date(end)) !== event.date) {
      return "span";
    }
  }
  return event.date;
}

function heading(key: string) {
  if (key === "span") return { label: "Sur plusieurs jours" };
  if (key === "unknown") return { label: "Dates à confirmer" };
  const date = { weekday: "", day: "", month: "", year: "" };
  for (const { type, value } of dayFormat.formatToParts(
    new Date(key + "T12:00:00Z"),
  )) {
    if (type === "weekday")
      date.weekday = value.charAt(0).toUpperCase() + value.slice(1);
    if (type === "day" || type === "month" || type === "year")
      date[type] = value;
  }
  return {
    label: `${date.weekday} ${date.day} ${date.month} ${date.year}`,
    date,
  };
}

/** Le SQL fournit déjà les séances de la fenêtre. Une carte par événement
 * et par jour réel, sans étendre les plages continues en dates fictives.
 * On garde la liste complète pour la fiche et le choix de séance. */
export function groupExplorerDays(events: EventItem[]): ExplorerDay[] {
  const groups = new Map<string, ExplorerDay>();

  function add(key: string, entry: ExplorerDay["events"][number]) {
    const group = groups.get(key);
    if (group) group.events.push(entry);
    else groups.set(key, { key, ...heading(key), events: [entry] });
  }

  for (const event of events) {
    if (!event.occurrences?.length) {
      add(groupKey(event), { event });
      continue;
    }

    const entries = new Map<string, { event: EventItem; sessionCount: number }>();
    for (const slot of event.occurrences) {
      const row = withEventItemDates(event, slot);
      const key = groupKey(row);
      const existing = entries.get(key);
      if (!existing) {
        entries.set(key, { event: row, sessionCount: 1 });
      } else {
        existing.sessionCount += 1;
        if (startsAt(row) < startsAt(existing.event)) existing.event = row;
      }
    }
    for (const [key, entry] of entries) add(key, entry);
  }

  // Une séance secondaire peut précéder la première séance d’une autre fiche.
  const days = Array.from(groups.values());
  for (const day of days) {
    day.events.sort((a, b) => startsAt(a.event) - startsAt(b.event));
  }
  return days.sort((a, b) => dayOrder(a.key).localeCompare(dayOrder(b.key)));
}

function startsAt(event: EventItem) {
  return event.startAt ? Date.parse(event.startAt) : Number.POSITIVE_INFINITY;
}

function dayOrder(key: string) {
  return key === "span" ? "" : key;
}
