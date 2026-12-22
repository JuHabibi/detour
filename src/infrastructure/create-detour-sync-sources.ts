import { MAPADO_CHECY_TENANT } from "./ticketing/mapado/mapado-config";
import { createMapadoPortalLoader, type LoadMapadoPortal } from "./ticketing/mapado/mapado-portal-loader";
import { reconcileMapadoSchedules } from "./ticketing/mapado/mapado-schedule";
import { isMapadoTenantCandidate } from "./ticketing/mapado/mapado-tenant";
import type { SyncSource } from "@/application/event-sync/sync-types";
import { BouillonEventAdapter } from "@/infrastructure/sources/bouillon/bouillon.adapter";
import { IngreAgendaEventAdapter } from "@/infrastructure/sources/ingre-agenda/ingre-agenda.adapter";
import { IngreMediathequeEventAdapter } from "@/infrastructure/sources/ingre-mediatheque/ingre-mediatheque.adapter";
import { OrleansEventAdapter } from "@/infrastructure/sources/orleans/orleans-event.adapter";
import { SaintJeanLeBlancEventAdapter } from "@/infrastructure/sources/saint-jean-le-blanc/saint-jean-le-blanc.adapter";
import { SaranEventAdapter } from "@/infrastructure/sources/saran/saran-event.adapter";

/**
 * Composition root sync DB — adapters sources bruts, hors composite/cache home.
 * Ajouter une source = une entrée ici, pas dans le moteur de sync.
 *
 * Ormes (`OrmesEventAdapter`) est conservé hors sync : ville-ormes.fr sert un
 * challenge anti-bot depuis Vercel. Réactivation = ré-ajouter l’entrée ici.
 */
export function createDetourSyncSources(
  loadPortal: LoadMapadoPortal = createMapadoPortalLoader(),
): SyncSource[] {
  return [
    {
      adapterId: "orleans",
      adapter: new OrleansEventAdapter(),
      async checkSchedules(events) {
        const tenant = MAPADO_CHECY_TENANT;
        if (!events.some((event) => isMapadoTenantCandidate(tenant, event))) {
          return { events, checks: [] };
        }
        const { catalog, error } = await loadPortal(tenant);
        if (error) throw new Error(error);
        return reconcileMapadoSchedules(events, tenant, catalog);
      },
    },
    {
      adapterId: "saran",
      adapter: new SaranEventAdapter(),
    },
    {
      adapterId: "ingre-agenda",
      adapter: new IngreAgendaEventAdapter(),
    },
    {
      adapterId: "ingre-mediatheque",
      adapter: new IngreMediathequeEventAdapter(),
    },
    {
      adapterId: "bouillon",
      adapter: new BouillonEventAdapter(),
    },
    {
      adapterId: "saint-jean-le-blanc",
      adapter: new SaintJeanLeBlancEventAdapter(),
    },
  ];
}
