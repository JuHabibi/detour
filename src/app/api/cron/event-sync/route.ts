import { isCronAuthorized } from "../is-cron-authorized";
import { buildEventSyncResponse } from "@/application/event-sync/build-event-sync-response";

export const runtime = "nodejs";

/**
 * GET cron Vercel — sync sources puis enrichissement disponibilité (best-effort isolé).
 * Une source en erreur → HTTP 503 (visible dans les logs Cron) ; busy seul → 200.
 */
export async function GET(request: Request): Promise<Response> {
  if (!isCronAuthorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  return buildEventSyncResponse();
}
