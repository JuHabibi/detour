import { recordRadarSelection } from "@/infrastructure/db/radar-history.repository";
import { readPublishedRadar } from "@/infrastructure/read-published-radar";
import { isCronAuthorized } from "../is-cron-authorized";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  if (!isCronAuthorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (process.env.VERCEL_ENV !== "production") {
    return Response.json({ error: "production_only" }, { status: 403 });
  }

  let ids: string[];
  try {
    ids = await readPublishedRadar();
  } catch {
    return Response.json({ error: "radar_unavailable" }, { status: 503 });
  }

  try {
    const inserted = await recordRadarSelection(ids, new Date());
    return Response.json(
      inserted ? { status: "recorded", count: ids.length } : { status: "already_recorded" },
    );
  } catch {
    return Response.json({ error: "radar_history_write_failed" }, { status: 500 });
  }
}
