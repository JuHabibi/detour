import { getCachedPublicHomeData } from "@/infrastructure/next-public-home-cache";

/**
 * Charge la Home publique (cache) — sans session ni favoris ni Explorer.
 * Auth / favoris : hydratation client après paint.
 */
export async function loadHomePage() {
  const publicData = await getCachedPublicHomeData();

  return {
    highlights: publicData.highlights,
    radarAlternatives: publicData.radarAlternatives,
    planningEvents: publicData.planningEvents,
    debugEvents: publicData.debugEvents,
    debugMeta: publicData.debugMeta,
  };
}
