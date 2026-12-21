import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { buildRadarRenewalAudit, type RadarExposure } from "@/application/debug/radar-renewal";
import { RADAR_RENEWAL_SQL } from "./radar-renewal.sql";

it("conserve l’antériorité au-delà de 30 jours et les événements disparus, en lecture seule", async () => {
  const db = new PGlite();
  try {
    for (const name of [
      "20260906120000_create_events_and_source_syncs.sql",
      "20261221170000_create_radar_daily_selections.sql",
    ]) {
      const file = new URL(`../../../db/migrations/${name}`, import.meta.url);
      await db.exec(readFileSync(file, "utf8").split("-- migrate:down")[0]);
    }
    await db.exec(`
      INSERT INTO events (id, adapter_id, title, start_at, last_seen_at) VALUES
        ('a', 'test', 'Spectacle', now(), now());
      INSERT INTO radar_daily_selections (captured_at, event_ids) VALUES
        ('2026-01-10 12:00Z', ARRAY['old']),
        ('2026-03-01 12:00Z', ARRAY['a']),
        ('2026-03-17 12:00Z', ARRAY['a']),
        ('2026-03-24 12:00Z', ARRAY['a']),
        ('2026-03-30 22:00Z', ARRAY['old', 'a', 'new']),
        ('2026-04-04 12:00Z', ARRAY['future']);
      BEGIN READ ONLY;
    `);
    const asOf = "2026-04-02";
    const { rows } = await db.query<RadarExposure>(RADAR_RENEWAL_SQL, [asOf, 30]);
    expect(rows).toHaveLength(6);
    const report = buildRadarRenewalAudit(rows, asOf);
    expect(report.latestDay).toBe("2026-03-31");
    expect(report.windows.map((w) => w.comparison?.referenceDay)).toEqual([
      "2026-03-24",
      "2026-03-17",
      "2026-03-01",
    ]);
    for (const w of report.windows) {
      expect(w.comparison?.arrivals).toMatchObject([
        { eventId: "old", title: null, firstSeenDay: "2026-01-10", kind: "returning" },
        { eventId: "new", kind: "first_observed" },
      ]);
      expect(w.events.find((e) => e.eventId === "a")?.title).toBe("Spectacle");
    }
    await db.exec("COMMIT");
  } finally {
    await db.close();
  }
}, 20_000);
