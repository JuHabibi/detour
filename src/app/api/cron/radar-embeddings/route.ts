import { isCronAuthorized } from "../is-cron-authorized";
import { getAiConfig } from "@/config/ai-config";
import { embedRadarTexts, RADAR_MODEL } from "@/infrastructure/ai/radar-embeddings";
import { pendingRadarInputs, storeRadarVectors } from "@/infrastructure/db/radar-embeddings.repository";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (process.env.VERCEL_ENV !== "production") {
    return Response.json({ error: "production_only" }, { status: 403 });
  }
  if (process.env.DETOUR_RADAR_EMBEDDINGS !== "1" || getAiConfig().displayMode !== "auto") {
    return Response.json({ status: "disabled" });
  }

  // Amorçage progressif, au plus 4 lots de 64 fiches par exécution.
  let indexed = 0;
  try {
    const pending = await pendingRadarInputs(RADAR_MODEL, 257);
    for (let i = 0; i < Math.min(pending.length, 256); i += 64) {
      const batch = pending.slice(i, i + 64);
      const vectors = await embedRadarTexts(batch.map(row => row.input));
      indexed += await storeRadarVectors(RADAR_MODEL, batch, vectors);
    }
    return Response.json({ status: "ok", indexed, more: pending.length > 256 });
  } catch (error) {
    console.error("[radar-embeddings]", error instanceof Error ? error.message : "failed");
    return Response.json({ error: "radar_embeddings_failed", indexed }, { status: 503 });
  }
}
