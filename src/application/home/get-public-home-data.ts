import {
  EventService,
  type UpcomingEventsPipeline,
} from "@/application/event.service";
import { buildEventsDebugMeta } from "@/application/build-events-debug-meta";
import type { EventsDebugMeta } from "@/application/debug/events-debug-meta";
import {
  mapDetourEventToEventItem,
  mapDetourHighlightToEventItem,
} from "@/application/map-detour-event-to-ui";
import { logRadarDiagnostics } from "@/application/home/radar-diagnostics";
import { buildRadarAlternatives } from "@/domain/editorial/radar-alternatives";
import type { RadarAlternative } from "@/domain/personalization/personal-radar";
import { getAiConfig } from "@/config/ai-config";
import { shouldExposeHomeDebug } from "@/config/home-debug";
import type { EventItem } from "@/data/types";
import type { DetourEvent } from "@/domain/events/event";
import { selectEventInWindow } from "@/domain/events/event-schedule";
import { isRadarEligibleAvailability } from "@/domain/events/event-availability";
import {
  rankDetourHighlightCandidates,
  type EventHighlight,
  type HighlightReason,
} from "@/domain/editorial/select-detour-highlights";
import { ingestionFromPlainEvents } from "@/application/ingestion/event-ingestion-result";
import type { AiShortlistBucketStats } from "@/application/ai/build-ai-highlight-shortlist";
import { createHighlightAssessmentProvider } from "@/infrastructure/ai/create-highlight-assessment-provider";
import {
  createNextAiAssessmentReadThrough,
  invalidateNextAiAssessmentCache,
} from "@/infrastructure/ai/next-ai-assessment-cache";
import { createHomeEventSource } from "@/infrastructure/create-detour-event-source";

const UPCOMING_WINDOW_DAYS = 180;

const EMPTY_BUCKET_STATS: AiShortlistBucketStats = {
  "deterministic-top": 0,
  "planning-top": 0,
  "booking-top": 0,
  "peripheral-top": 0,
  "future-top": 0,
};

const eventService = new EventService(
  createHomeEventSource(),
  createHighlightAssessmentProvider(),
  {
    aiConfig: getAiConfig(),
    readThrough: createNextAiAssessmentReadThrough(),
    onForceInvalidate: invalidateNextAiAssessmentCache,
  },
);

/** Read model public Home — aucun user / session / favori ; pas d’Explorer. */
export type PublicHomeData = {
  highlights: EventItem[];
  radarAlternatives: RadarAlternative<EventItem>[];
  planningEvents: EventItem[];
  debugEvents?: EventItem[];
  debugMeta?: EventsDebugMeta;
};

export type GetPublicHomeDataParams = {
  from: Date;
  to: Date;
  /** Env-based (pas user). Inclus dans le compute, pas dans une clé user. */
  exposeDebug?: boolean;
};

/** Métadonnées shortlist sans re-embarquer `DetourEvent`. */
export type PublicHomeAiShortlistRef = {
  eventId: string;
  score: number;
  planningScore: number;
  reasons: HighlightReason[];
};

/**
 * Snapshot Home slim — une seule copie du corpus + refs shortlist.
 * Destiné au `unstable_cache` public (limite Data Cache 2 Mo).
 * Sans première page Explorer (chargée sur `/explorer`).
 */
export type PublicHomeSnapshot = {
  events: DetourEvent[];
  aiShortlist: PublicHomeAiShortlistRef[];
  exposeDebug: boolean;
};

export function measurePublicHomeSnapshotBytes(
  snapshot: PublicHomeSnapshot,
): number {
  return Buffer.byteLength(JSON.stringify(snapshot), "utf8");
}

export function toPublicHomeSnapshotSlim(params: {
  events: DetourEvent[];
  aiShortlist: EventHighlight[];
  exposeDebug: boolean;
}): PublicHomeSnapshot {
  return {
    events: params.events,
    aiShortlist: params.aiShortlist.map((item) => ({
      eventId: item.event.id,
      score: item.score,
      planningScore: item.planningScore,
      reasons: item.reasons,
    })),
    exposeDebug: params.exposeDebug,
  };
}

/**
 * Reconstitue le pipeline pour `finalizeUpcomingWithAutoAi`.
 * Ranking recalculé au même instant métier ; shortlist via ids, dans son ordre.
 */
export function reviveUpcomingPipelineFromSlim(
  snapshot: PublicHomeSnapshot,
  now: Date = new Date(),
): UpcomingEventsPipeline {
  const eventsById = new Map(
    snapshot.events.map((event) => [event.id, event] as const),
  );

  const radarEligibleEvents = snapshot.events.filter((event) =>
    isRadarEligibleAvailability(event.availabilityStatus),
  );
  const rankedCandidates = rankDetourHighlightCandidates(radarEligibleEvents, { now });
  const rankedById = new Map(rankedCandidates.map((item) => [item.event.id, item]));
  // Même membership/ordre de shortlist ; scores temporels cohérents avec la
  // séance courante, et jamais les métadonnées d'une ancienne séance.
  const aiShortlist = snapshot.aiShortlist.flatMap((ref) => {
    if (!eventsById.has(ref.eventId)) {
      throw new Error(`PublicHomeSnapshot shortlist ref missing event ${ref.eventId}`);
    }
    const candidate = rankedById.get(ref.eventId);
    return candidate ? [candidate] : [];
  });

  const highlightCandidates = rankedCandidates.slice(0, 20);

  return {
    ingestion: ingestionFromPlainEvents(snapshot.events),
    rawEvents: snapshot.events,
    classifiedEvents: snapshot.events,
    events: snapshot.events,
    duplicates: [],
    rankedCandidates,
    highlightCandidates,
    aiShortlist,
    aiShortlistInclusion: {},
    aiShortlistBucketSizes: EMPTY_BUCKET_STATS,
  };
}

function toPublicHomeData(
  result: Awaited<ReturnType<EventService["finalizeUpcomingWithAutoAi"]>>,
  exposeDebug: boolean,
  now: Date,
): PublicHomeData {
  return {
    highlights: result.highlights.map((highlight) =>
      mapDetourHighlightToEventItem(highlight),
    ),
    radarAlternatives: process.env.DETOUR_RADAR_EMBEDDINGS !== "1" ? [] : buildRadarAlternatives(
      result.highlights, result.aiShortlist, result.aiAssessments, now,
    ).map(({ replaces, conflicts, highlight }) => ({
      replaces, conflicts,
      event: mapDetourHighlightToEventItem(highlight),
    })),
    planningEvents: result.planningEvents.map((item) =>
      mapDetourEventToEventItem(item.event),
    ),
    debugEvents: exposeDebug
      ? result.events.map((event) => mapDetourEventToEventItem(event))
      : undefined,
    debugMeta: exposeDebug ? buildEventsDebugMeta(result) : undefined,
  };
}

/**
 * Compute Home slim sans IA — destiné au callback `unstable_cache` public.
 * Radar / planning uniquement — pas d’Explorer.
 */
export async function getPublicHomeSnapshot(
  params: GetPublicHomeDataParams,
): Promise<PublicHomeSnapshot> {
  const exposeDebug = params.exposeDebug ?? shouldExposeHomeDebug();

  const pipeline = await eventService.buildUpcomingPipeline({
    from: params.from,
    to: params.to,
  });

  return toPublicHomeSnapshotSlim({
    events: pipeline.events,
    aiShortlist: pipeline.aiShortlist,
    exposeDebug,
  });
}

/**
 * Assessment IA + mapping UI — **hors** scope `unstable_cache` Home.
 */
export async function materializePublicHomeData(
  snapshot: PublicHomeSnapshot,
  now: Date = new Date(),
): Promise<PublicHomeData> {
  const projected = projectPublicHomeSnapshot(snapshot, now);
  const result = await eventService.finalizeUpcomingWithAutoAi(
    reviveUpcomingPipelineFromSlim(projected, now),
    now,
  );
  logRadarDiagnostics(snapshot, result, now);
  return toPublicHomeData(result, snapshot.exposeDebug, now);
}

/** Projection pure : conserve les faits évalués, ne modifie jamais le snapshot. */
export function projectPublicHomeSnapshot(
  snapshot: PublicHomeSnapshot,
  now: Date,
): PublicHomeSnapshot {
  const window = publicHomeUpcomingWindow(now);
  const events = snapshot.events.flatMap((event) => {
    const selected = selectEventInWindow({
      ...event,
      sourceDates: event.sourceDates ?? {
        startAt: event.startAt, endAt: event.endAt,
      },
    }, { ...window, now });
    return selected ? [selected] : [];
  });
  const ids = new Set(events.map((event) => event.id));
  return {
    ...snapshot,
    events,
    aiShortlist: snapshot.aiShortlist.filter((ref) => ids.has(ref.eventId)),
  };
}

/**
 * Charge Radar + planning pour la Home.
 * Page-loader helper — pas de données authentifiées ni d’Explorer.
 */
export async function getPublicHomeData(
  params: GetPublicHomeDataParams,
): Promise<PublicHomeData> {
  return materializePublicHomeData(await getPublicHomeSnapshot(params), params.from);
}

/** Fenêtre calendaire alignée sur loadHomePage historique. */
export function publicHomeUpcomingWindow(now: Date = new Date()): {
  from: Date;
  to: Date;
} {
  const from = new Date(now);
  const to = new Date(from);
  to.setDate(to.getDate() + UPCOMING_WINDOW_DAYS);
  return { from, to };
}
