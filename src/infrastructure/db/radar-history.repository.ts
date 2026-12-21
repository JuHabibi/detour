import "server-only";
import { getPool, type DbQueryable } from "./postgres";

/** Premier relevé valide du jour, y compris si deux crons arrivent ensemble. */
export async function recordRadarSelection(
  eventIds: string[],
  capturedAt: Date,
  db: DbQueryable = getPool(),
): Promise<boolean> {
  const result = await db.query(
    `INSERT INTO radar_daily_selections (captured_at, event_ids)
     VALUES ($1, $2::text[])
     ON CONFLICT (selection_day) DO NOTHING
     RETURNING selection_day`,
    [capturedAt.toISOString(), eventIds],
  );
  return result.rows.length === 1;
}
