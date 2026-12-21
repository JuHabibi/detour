import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DbQueryable } from "./postgres";
import { recordRadarSelection } from "./radar-history.repository";

const [up, down] = readFileSync(
  new URL("../../../db/migrations/20261221170000_create_radar_daily_selections.sql", import.meta.url),
  "utf8",
).split("-- migrate:down");

describe("Historique quotidien du Radar", () => {
  let db: PGlite;
  let client: DbQueryable;

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(up);
    client = {
      query: (sql: string, values?: unknown[]) => db.query(sql, values),
    } as unknown as DbQueryable;
  });
  beforeEach(async () => { await db.exec("TRUNCATE radar_daily_selections"); });
  afterAll(async () => {
    await db.exec(down);
    await db.close();
  });

  function record(iso: string, ids: string[]) {
    return recordRadarSelection(ids, new Date(iso), client);
  }

  it("fige toute la sélection au premier relevé et garde le rang de chaque événement", async () => {
    expect(await record("2026-12-20T23:00:00Z", ["b", "a"])).toBe(true);
    expect(await record("2026-12-21T22:59:59Z", ["a", "c", "d"])).toBe(false);
    const result = await db.query(
      "SELECT selection_day::text, event_id, position::int FROM radar_exposures ORDER BY position",
    );
    expect(result.rows).toEqual([
      { selection_day: "2026-12-21", event_id: "b", position: 1 },
      { selection_day: "2026-12-21", event_id: "a", position: 2 },
    ]);
  });

  it("retrouve la première apparition après une absence, même avec une fenêtre filtrée", async () => {
    await record("2026-07-01T21:59:59Z", ["a", "b"]);
    await record("2026-07-01T22:00:00Z", ["b"]);
    await record("2026-07-04T10:00:00Z", ["c", "a"]);
    const result = await db.query(
      `SELECT event_id, first_seen_day::text FROM radar_exposures
       WHERE selection_day >= '2026-07-04' ORDER BY position`,
    );
    expect(result.rows).toEqual([
      { event_id: "c", first_seen_day: "2026-07-04" },
      { event_id: "a", first_seen_day: "2026-07-01" },
    ]);
    expect((await db.query("SELECT * FROM radar_daily_selections")).rows).toHaveLength(3);
  });

  it("un relevé vide ne bloque pas la reprise", async () => {
    const now = "2026-10-25T01:30:00Z";
    await expect(record(now, [])).rejects.toThrow();
    expect(await record(now, ["a"])).toBe(true);
  });
});
