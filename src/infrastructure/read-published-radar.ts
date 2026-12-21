import "server-only";
import { PUBLIC_SITE_ORIGIN } from "@/config/site";

/**
 * Contrat SSR de DetourSection. La page servie peut différer d'une nouvelle
 * matérialisation pendant la revalidation ISR. Aucune dépendance au texte ou au RSC.
 */
export async function readPublishedRadar(): Promise<string[]> {
  const response = await fetch(PUBLIC_SITE_ORIGIN, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status !== 200 || !response.headers.get("content-type")?.startsWith("text/html")) {
    throw new Error("Unexpected Home response");
  }

  const html = await response.text();
  const matches = [...html.matchAll(/\sdata-radar-ids="([^"]+)"/g)];
  if (matches.length !== 1) throw new Error("Missing or ambiguous Radar");

  const ids: unknown = JSON.parse(decodeURIComponent(matches[0][1]));
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    !ids.every((id) => typeof id === "string" && id.trim().length > 0) ||
    new Set(ids).size !== ids.length
  ) {
    throw new Error("Invalid Radar IDs");
  }
  return ids;
}
