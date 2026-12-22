import type { LoadMapadoPortal } from "@/infrastructure/ticketing/mapado/mapado-portal-loader";
import { syncEventSources } from "@/application/event-sync/sync-event-sources";
import type { SyncResult } from "@/application/event-sync/sync-types";
import { createDetourSyncSources } from "@/infrastructure/create-detour-sync-sources";

const UPCOMING_WINDOW_DAYS = 180;

/**
 * Orchestration Detour → syncEventSources (sources de createDetourSyncSources).
 * Pas d’auth / HTTP — réservé aux routes.
 */
export async function runDetourEventSync(options?: {
  now?: () => Date;
  loadPortal?: LoadMapadoPortal;
}): Promise<SyncResult[]> {
  const getNow = options?.now ?? (() => new Date());
  const now = getNow();
  const from = now;
  const to = new Date(now);
  to.setDate(to.getDate() + UPCOMING_WINDOW_DAYS);

  return syncEventSources({
    sources: createDetourSyncSources(options?.loadPortal),
    from,
    to,
    now: getNow,
  });
}
