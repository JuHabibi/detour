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
  events: { event: EventItem; index: number }[];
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

/** Une entrée par carte, sur sa séance projetée. Ne jamais étendre une plage en séances. */
export function groupExplorerDays(events: EventItem[]): ExplorerDay[] {
  const groups = new Map<string, ExplorerDay>();
  for (const [index, event] of events.entries()) {
    const key = groupKey(event);
    const group = groups.get(key);
    if (group) group.events.push({ event, index });
    else groups.set(key, { key, ...heading(key), events: [{ event, index }] });
  }
  return Array.from(groups.values());
}
