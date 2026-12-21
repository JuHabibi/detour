export const RADAR_WINDOWS = [7, 14, 30] as const;

export type RadarExposure = {
  day: string;
  eventId: string;
  title: string | null;
  position: number;
  firstSeenDay: string;
};

type ExposureSummary = {
  eventId: string;
  title: string | null;
  firstSeenDay: string;
  days: number;
  top3Days: number;
  leadDays: number;
  returnDays: string[];
};

// Les dates SQL sont déjà des jours civils de Paris. UTC sert uniquement à
// décaler les clés YYYY-MM-DD sans traverser les changements d'heure locaux.
function daysBefore(day: string, count: number) {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() - count);
  return date.toISOString().slice(0, 10);
}

function compareEditions(current: RadarExposure[], previous: RadarExposure[]) {
  const referenceDay = previous[0].day;
  const previousIds = new Set(previous.map((row) => row.eventId));
  const arrivals = current.filter((row) => !previousIds.has(row.eventId));
  const top3 = current.slice(0, 3);
  const oldTop3 = new Set(previous.slice(0, 3).map((row) => row.eventId));
  return {
    referenceDay,
    currentSize: current.length,
    previousSize: previous.length,
    renewalRate: arrivals.length / current.length,
    arrivals: arrivals.map((row) => ({
      ...row,
      kind: row.firstSeenDay > referenceDay ? "first_observed" : "returning",
    })),
    top3Size: top3.length,
    retainedTop3: top3.filter((row) => oldTop3.has(row.eventId)).length,
    sameLead: current[0].eventId === previous[0].eventId,
  };
}

export function buildRadarRenewalAudit(rows: RadarExposure[], asOf: string) {
  const byDay = new Map<string, RadarExposure[]>();
  for (const row of rows) {
    if (row.day > asOf) continue;
    const edition = byDay.get(row.day) ?? [];
    edition.push(row);
    byDay.set(row.day, edition);
  }
  for (const edition of byDay.values()) {
    edition.sort((a, b) => a.position - b.position);
  }
  const latestDay = [...byDay.keys()].sort().at(-1);
  if (!latestDay) return { asOf, latestDay: null, windows: [] };
  const current = byDay.get(latestDay)!;

  const windows = RADAR_WINDOWS.map((days) => {
    const reference = byDay.get(daysBefore(latestDay, days));
    const exposure = new Map<string, ExposureSummary>();
    const missingDays: string[] = [];
    let comparablePairs = 0;
    for (let offset = days - 1; offset >= 0; offset--) {
      const day = daysBefore(latestDay, offset);
      const edition = byDay.get(day);
      if (!edition) {
        missingDays.push(day);
        continue;
      }
      const yesterday = byDay.get(daysBefore(day, 1));
      if (yesterday) comparablePairs++;
      for (const { eventId, title, firstSeenDay, position } of edition) {
        const entry: ExposureSummary = exposure.get(eventId) ?? {
          eventId,
          title,
          firstSeenDay,
          days: 0,
          top3Days: 0,
          leadDays: 0,
          returnDays: [],
        };
        entry.days++;
        if (position <= 3) entry.top3Days++;
        if (position === 1) entry.leadDays++;
        // Pas de retour déduit d'un trou dans les relevés.
        if (yesterday && firstSeenDay < day && !yesterday.some((e) => e.eventId === eventId)) {
          entry.returnDays.push(day);
        }
        exposure.set(eventId, entry);
      }
    }
    const events = [...exposure.values()].sort(
      (a, b) =>
        b.days - a.days ||
        b.top3Days - a.top3Days ||
        b.leadDays - a.leadDays ||
        a.eventId.localeCompare(b.eventId),
    );
    return {
      days,
      from: daysBefore(latestDay, days - 1),
      observedDays: days - missingDays.length,
      missingDays,
      comparison: reference ? compareEditions(current, reference) : null,
      comparablePairs,
      returns: comparablePairs
        ? events.reduce((n, event) => n + event.returnDays.length, 0)
        : null,
      uniqueEvents: events.length,
      events,
    };
  });
  return { asOf, latestDay, windows };
}

export function formatRadarRenewalAudit(report: ReturnType<typeof buildRadarRenewalAudit>) {
  const { latestDay, asOf, windows } = report;
  if (!latestDay) return `Aucun relevé du Radar au ${asOf}.`;
  const lines = [`Radar · dernier relevé le ${latestDay} (Paris)`];
  if (latestDay !== asOf) lines.push(`Aucun relevé plus récent au ${asOf}.`);
  const label = (event: { title: string | null; eventId: string }) =>
    event.title?.replace(/\s+/g, " ").trim() || event.eventId;
  for (const w of windows) {
    lines.push(
      "",
      `${w.days} jours · du ${w.from} au ${latestDay} · ${w.observedDays}/${w.days} relevés · ${w.uniqueEvents} événements distincts`,
    );
    const c = w.comparison;
    if (c) {
      const percent = (100 * c.renewalRate).toLocaleString("fr-FR", {
        maximumFractionDigits: 1,
      });
      lines.push(
        `  Par rapport au ${c.referenceDay} · ${c.arrivals.length}/${c.currentSize} entrées (${percent} %) · Top 3 commun ${c.retainedTop3}/${c.top3Size} · tête ${c.sameLead ? "inchangée" : "différente"}`,
      );
      for (const event of c.arrivals) {
        lines.push(
          `    #${event.position} · ${event.kind === "first_observed" ? "première apparition observée" : "déjà vu"} · ${label(event)}`,
        );
      }
    } else {
      lines.push(
        `  Comparaison indisponible · aucun relevé le ${daysBefore(latestDay, w.days)}`,
      );
    }
    lines.push(
      `  Retours observés · ${w.returns ?? "indisponible"} · ${w.comparablePairs}/${w.days} transitions quotidiennes comparables`,
    );
    for (const event of w.events.filter((e) => e.returnDays.length)) {
      lines.push(`    ${event.returnDays.join(", ")} · ${label(event)}`);
    }
    if (w.observedDays > 1) {
      lines.push("  Les plus exposés · présence / Top 3 / tête (jours)");
      for (const e of w.events.slice(0, 5)) {
        lines.push(`    ${e.days} / ${e.top3Days} / ${e.leadDays} · ${label(e)}`);
      }
    }
  }
  return lines.join("\n");
}
