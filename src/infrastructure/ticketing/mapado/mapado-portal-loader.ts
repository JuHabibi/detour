import { SOURCE_HTTP_TIMEOUT_MS, withHttpTimeout } from "@/infrastructure/http/http-timeout";
import { parseMapadoPortalCatalog, type MapadoCatalogEntry } from "./mapado-portal-catalog";
import type { MapadoTenantConfig } from "./mapado-tenant";

type PortalSnapshot = {
  catalog: MapadoCatalogEntry[];
  fetchOk: boolean;
  error?: string;
};

export type LoadMapadoPortal = (tenant: MapadoTenantConfig) => Promise<PortalSnapshot>;

/** Une instance par exécution. Horaires et disponibilités voient le même catalogue,
 * même en cas d'échec. Ne jamais partager ce cache entre deux synchronisations. */
export function createMapadoPortalLoader(options: {
  fetchImpl?: typeof fetch;
  httpTimeoutMs?: number;
} = {}): LoadMapadoPortal {
  const snapshots = new Map<string, Promise<PortalSnapshot>>();

  async function load(tenant: MapadoTenantConfig): Promise<PortalSnapshot> {
    try {
      const response = await (options.fetchImpl ?? fetch)(
        tenant.portalUrl,
        withHttpTimeout(options.httpTimeoutMs ?? SOURCE_HTTP_TIMEOUT_MS, {
          headers: { "user-agent": "DetourAvailabilityBot/1.0", "accept-language": "fr-FR,fr;q=0.9" },
          redirect: "follow",
          cache: "no-store",
        }),
      );
      if (!response.ok) {
        return { catalog: [], fetchOk: false, error: `portal_http_${response.status}` };
      }
      const catalog = parseMapadoPortalCatalog(await response.text(), tenant.portalUrl, {
        ignoredCatalogTitles: tenant.ignoredCatalogTitles,
      });
      return { catalog, fetchOk: true, error: catalog.length ? undefined : "portal_catalog_empty" };
    } catch (error) {
      return {
        catalog: [],
        fetchOk: false,
        error: `portal_fetch:${error instanceof Error ? error.message : "unknown"}`,
      };
    }
  }

  return (tenant) => {
    const current = snapshots.get(tenant.id) ?? load(tenant);
    snapshots.set(tenant.id, current);
    return current;
  };
}
