"use server";

import { getAccountAuthState } from "@/app/_server/get-account-auth-state";
import { mapDetourEventToEventItem } from "@/application/map-detour-event-to-ui";
import type { EventItem } from "@/data/types";
import {
  MAX_RADAR_ALTERNATIVES, MIN_RADAR_FAVORITES, PERSONAL_RADAR_SLOTS,
  rankRadarMatches, type RadarMatch,
} from "@/domain/personalization/personal-radar";
import { radarSimilarities } from "@/infrastructure/db/radar-embeddings.repository";
import { RADAR_MODEL } from "@/infrastructure/ai/radar-embeddings";
import {
  addFavorite as insertFavorite,
  listFavoriteEventIdsForUser,
  listFavoriteEventsForUser,
  removeFavorite as deleteFavorite,
} from "@/infrastructure/db/favorite.repository";

export type FavoriteActionResult =
  | { ok: true }
  | { ok: false; reason: "unauthenticated" | "invalid" | "error" };

export type RemoveFavoriteActionResult =
  | FavoriteActionResult
  | { ok: false; reason: "confirmation_required" };

export type ListMyFavoriteEventIdsResult =
  | { ok: true; eventIds: string[]; radarMatches?: RadarMatch[] }
  | { ok: false; reason: "unauthenticated" | "error" };

export type ListMyFavoriteEventsResult =
  | { ok: true; events: EventItem[] }
  | { ok: false; reason: "unauthenticated" | "error" };

function normalizeEventId(eventId: unknown): string | null {
  if (typeof eventId !== "string") return null;
  const trimmed = eventId.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Liste les IDs favoris de la session courante.
 * Aucun userId client — scopé session serveur.
 */
export async function listMyFavoriteEventIds(): Promise<ListMyFavoriteEventIdsResult> {
  const auth = await getAccountAuthState({ disableRefresh: true });
  if (auth.status !== "authenticated") {
    return { ok: false, reason: "unauthenticated" };
  }
  return loadFavoriteIds(auth.user.id);
}

async function loadFavoriteIds(userId: string): Promise<ListMyFavoriteEventIdsResult> {
  try {
    return { ok: true, eventIds: await listFavoriteEventIdsForUser(userId) };
  } catch (error) {
    console.error("[detour:favorites] listMyFavoriteEventIds failed", error);
    return { ok: false, reason: "error" };
  }
}

function validIds(ids: unknown, limit: number): ids is string[] {
  return Array.isArray(ids) && ids.length > 0 && ids.length <= limit &&
    ids.every(id => typeof id === "string" && id.length > 0 && id.length <= 256);
}

export async function listMyRadarFavorites(
  candidates: string[], slots: string[],
): Promise<ListMyFavoriteEventIdsResult> {
  const auth = await getAccountAuthState({ disableRefresh: true });
  if (auth.status !== "authenticated") {
    return { ok: false, reason: "unauthenticated" };
  }
  const favorites = await loadFavoriteIds(auth.user.id);
  if (!favorites.ok || favorites.eventIds.length < MIN_RADAR_FAVORITES ||
      process.env.DETOUR_RADAR_EMBEDDINGS !== "1" ||
      !validIds(candidates, MAX_RADAR_ALTERNATIVES) || !validIds(slots, PERSONAL_RADAR_SLOTS)) {
    return favorites;
  }

  try {
    const rows = await radarSimilarities(auth.user.id, [...candidates, ...slots], RADAR_MODEL);
    return { ...favorites, radarMatches: rankRadarMatches(rows, slots) };
  } catch {
    // Une migration manquante ou un incident de lecture ne doit jamais masquer les cœurs.
    console.warn("[detour:radar] affinity unavailable");
    return favorites;
  }
}

/**
 * Favoris complets (EventItem) pour mon parcours culturel.
 * Inclut les favoris hors carnet — les carnets ne sont pas un prérequis.
 */
export async function listMyFavoriteEvents(): Promise<ListMyFavoriteEventsResult> {
  const auth = await getAccountAuthState();
  if (auth.status !== "authenticated") {
    return { ok: false, reason: "unauthenticated" };
  }

  try {
    const rows = await listFavoriteEventsForUser(auth.user.id);
    return {
      ok: true,
      events: rows.map(mapDetourEventToEventItem),
    };
  } catch (error) {
    console.error("[detour:favorites] listMyFavoriteEvents failed", error);
    return { ok: false, reason: "error" };
  }
}

/**
 * Ajoute un favori pour l’utilisateur de la session courante.
 * Le client n’envoie que `eventId` — jamais de `userId`.
 * À l'ajout comme au retrait, le cœur est mis à jour localement. Un renouvellement
 * du cookie ici relancerait le rendu de la Home pendant l'interaction.
 */
export async function addFavorite(
  eventId: string,
): Promise<FavoriteActionResult> {
  const id = normalizeEventId(eventId);
  if (!id) return { ok: false, reason: "invalid" };

  const auth = await getAccountAuthState({ disableRefresh: true });
  if (auth.status !== "authenticated") {
    return { ok: false, reason: "unauthenticated" };
  }

  try {
    await insertFavorite(auth.user.id, id);
    return { ok: true };
  } catch (error) {
    console.error("[detour:favorites] addFavorite failed", error);
    return { ok: false, reason: "error" };
  }
}

/**
 * Retire un favori pour l’utilisateur de la session courante.
 * Le premier appel demande confirmation si l'événement est dans un carnet.
 * Le second appel confirmé retire les appartenances et le favori en transaction.
 */
export async function removeFavorite(
  eventId: string,
  confirmCarnetRemoval = false,
): Promise<RemoveFavoriteActionResult> {
  const id = normalizeEventId(eventId);
  if (!id) return { ok: false, reason: "invalid" };

  const auth = await getAccountAuthState({ disableRefresh: true });
  if (auth.status !== "authenticated") {
    return { ok: false, reason: "unauthenticated" };
  }

  try {
    const outcome = await deleteFavorite(
      auth.user.id,
      id,
      confirmCarnetRemoval === true,
    );
    if (outcome === "confirmation_required") {
      return { ok: false, reason: "confirmation_required" };
    }
    return { ok: true };
  } catch (error) {
    console.error("[detour:favorites] removeFavorite failed", error);
    return { ok: false, reason: "error" };
  }
}
