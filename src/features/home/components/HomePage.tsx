"use client";

import dynamic from "next/dynamic";
import { OrganizeInCarnetModal } from "@/components/carnets/OrganizeInCarnetModal";
import { EventDetailModal } from "@/components/event/EventDetailModal";
import { Header } from "@/components/layout/Header";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { PendingFavoriteAfterAuthGate } from "@/components/favorites/PendingFavoriteAfterAuthGate";
import { FavoriteAuthModal } from "@/components/favorites/FavoriteAuthModal";
import { listMyRadarFavorites } from "@/app/actions/favorites";
import { personalizeRadar, PERSONAL_RADAR_SLOTS, type RadarAlternative } from "@/domain/personalization/personal-radar";
import { usePersonalData } from "@/components/personal/usePersonalData";
import { useEventPersonalActions } from "@/components/personal/useEventPersonalActions";
import { HeroFilters } from "@/features/home/components/HeroFilters";
import { HomeAccountTable } from "@/features/home/components/HomeAccountTable";
import { DetourSection } from "@/features/home/components/radar/DetourSection";
import { resolveRadarPickReason } from "@/features/home/resolve-radar-pick-reason";
import { authClient } from "@/lib/auth-client";
import { verifiedAuthUserId } from "@/lib/auth-session";
import type { EventsDebugMeta } from "@/application/debug/events-debug-meta";
import type { EventItem } from "@/data/types";
import { useState } from "react";

const HomeDebugSection = dynamic(
  () =>
    import("@/features/home/debug/HomeDebugSection").then(
      (mod) => mod.HomeDebugSection,
    ),
  { ssr: false },
);

type HomePageProps = {
  /** Highlights radar — indépendants des filtres d’exploration. */
  highlights: EventItem[];
  radarAlternatives: RadarAlternative<EventItem>[];
  /**
   * Sélection planning métier — conservée (debug / futurs usages).
   * Section publique masquée temporairement.
   */
  planningEvents: EventItem[];
  /**
   * Corpus complet pour le panneau debug uniquement.
   * Absent en production (`shouldExposeHomeDebug` false).
   */
  debugEvents?: EventItem[];
  /** Absent en production — panneau debug non monté. */
  debugMeta?: EventsDebugMeta;
};

export function HomePage({
  highlights,
  radarAlternatives,
  debugEvents,
  debugMeta,
}: HomePageProps) {
  const { data: session, isPending: isSessionPending } = authClient.useSession();
  const userId = verifiedAuthUserId(session);
  const headerUser =
    userId && session?.user
      ? {
          name: session.user.name ?? "",
          email: session.user.email ?? "",
        }
      : null;

  const personal = usePersonalData({
    userId,
    isSessionPending,
    loadCarnets: true,
    listFavoriteIds: radarAlternatives.length ? () => listMyRadarFavorites(
      radarAlternatives.map(item => item.event.id),
      highlights.slice(-PERSONAL_RADAR_SLOTS).map(item => item.id),
    ) : undefined,
  });

  const actions = useEventPersonalActions({
    userId,
    isSessionPending,
    returnPath: "/",
    favorites: personal.favorites,
    addFavoriteLocally: personal.addFavoriteLocally,
    rollbackFavoriteAdd: personal.rollbackFavoriteAdd,
    removeFavoriteLocally: personal.removeFavoriteLocally,
  });

  const [overrideHighlights, setOverrideHighlights] = useState<EventItem[] | null>(
    null,
  );
  const [liveDebugMeta, setLiveDebugMeta] = useState(debugMeta);
  const [prevDebugMeta, setPrevDebugMeta] = useState(debugMeta);

  if (debugMeta !== prevDebugMeta) {
    setPrevDebugMeta(debugMeta);
    setLiveDebugMeta(debugMeta);
    setOverrideHighlights(null);
  }

  const displayedHighlights = overrideHighlights ??
    personalizeRadar(highlights, radarAlternatives, personal.favoriteSnapshot);

  return (
    <div id="top" className="min-h-screen bg-paper">
      <Header
        favoriteCount={personal.favorites.size}
        user={headerUser}
        showFriseNav={actions.isAuthenticated}
      />
      {actions.isAuthenticated ? (
        <PendingFavoriteAfterAuthGate
          enabled
          onFavoriteSaved={actions.handlePendingFavoriteSaved}
        />
      ) : null}
      <main>
        {actions.favoriteError ||
        actions.removeError ||
        personal.favoritesError ||
        personal.carnetsError ? (
          <div className="border-b border-line py-3">
            <div className="detour-shell flex flex-col gap-2">
              {actions.favoriteError || actions.removeError ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-coral" role="alert">
                    {actions.favoriteError || actions.removeError}
                  </p>
                  <button
                    type="button"
                    onClick={actions.clearErrors}
                    className="text-[12px] text-sand underline decoration-line underline-offset-4 hover:text-ink"
                  >
                    Fermer
                  </button>
                </div>
              ) : null}
              {personal.favoritesError ? (
                <p className="text-sm text-coral" role="alert">
                  {personal.favoritesError}{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={personal.retryFavorites}
                  >
                    Réessayer
                  </button>
                </p>
              ) : null}
              {personal.carnetsError ? (
                <p className="text-sm text-coral" role="alert">
                  {personal.carnetsError}{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={personal.retryCarnets}
                  >
                    Réessayer
                  </button>
                </p>
              ) : null}
            </div>
          </div>
        ) : null}
        <HeroFilters hasSelection={displayedHighlights.length > 0} />
        <DetourSection
          events={displayedHighlights}
          favorites={personal.favorites as Set<string>}
          onToggleFavorite={actions.toggleFavorite}
          carnetCounts={personal.carnetCounts as Map<string, number>}
          onOrganizeCarnets={
            actions.isAuthenticated ? actions.handleOrganizeCarnets : undefined
          }
          onOpenDetail={actions.openEventDetail}
        />
        {!isSessionPending && !userId ? <HomeAccountTable /> : null}
        {liveDebugMeta && debugEvents ? (
          <HomeDebugSection
            events={debugEvents}
            meta={liveDebugMeta}
            onManualAiResult={({
              highlights: nextHighlights,
              debugMeta: nextMeta,
            }) => {
              setOverrideHighlights(nextHighlights);
              setLiveDebugMeta(nextMeta);
            }}
          />
        ) : null}
      </main>
      {actions.detail ? (
        <EventDetailModal
          canExportCalendar={actions.canExportCalendar}
          event={actions.detail.event}
          surface={actions.detail.surface}
          onClose={actions.closeEventDetail}
          returnFocusTo={actions.detail.trigger}
          radarPickReason={
            actions.detail.surface === "radar"
              ? resolveRadarPickReason(actions.detail.event)
              : null
          }
        />
      ) : null}
      {actions.organizeEvent &&
      personal.hasCarnetsState &&
      userId &&
      !(personal.carnetsError && personal.groups.length === 0) ? (
        <OrganizeInCarnetModal
          event={actions.organizeEvent}
          groups={personal.groups}
          memberships={personal.memberships}
          isFavorite={personal.favorites.has(actions.organizeEvent.id)}
          onClose={actions.closeOrganizeModal}
          returnFocusTo={actions.organizeTrigger}
          onGroupsChange={personal.replaceGroups}
          onMembershipsChange={(next) =>
            personal.replaceMemberships([actions.organizeEvent!.id], next)
          }
          onFavoriteAdded={personal.addFavoriteLocally}
          onFavoriteRemoved={personal.removeFavoriteLocally}
        />
      ) : null}
      {actions.authFavoriteEventId ? (
        <FavoriteAuthModal
          eventId={actions.authFavoriteEventId}
          returnPath={actions.returnPath}
          onClose={actions.closeFavoriteAuth}
          returnFocusTo={actions.authFavoriteTrigger}
        />
      ) : null}
      {actions.removeConfirmation}
      <SiteFooter />
    </div>
  );
}
