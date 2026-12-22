import type { DetourEvent } from "@/domain/events/event";
import type { EventSource } from "@/application/ports/event-source";

export const SYNC_LEASE_TTL_MS = 20 * 60 * 1000;

export type ScheduleCheck = {
  eventId: string;
  sourceStart: string;
  ticketingStart?: string;
  reason: "corrected" | "ambiguous" | "unverified" | "inconsistent_schedule";
};

export type SyncSource = {
  adapterId: string;
  adapter: EventSource;
  checkSchedules?: (events: DetourEvent[]) => Promise<{
    events: DetourEvent[];
    checks: ScheduleCheck[];
  }>;
};

export type SyncErrorCode =
  | "empty_corpus"
  | "fetch_failed"
  | "transaction_failed"
  | "database_failed";

export const SYNC_ERROR_MESSAGE_SAFE: Record<SyncErrorCode, string> = {
  empty_corpus: "empty corpus rejected",
  fetch_failed: "external source fetch failed",
  transaction_failed: "sync transaction failed",
  database_failed: "database operation failed",
};

export type SyncResult =
  | {
      adapterId: string;
      status: "success";
      fetchedCount: number;
      deactivatedCount: number;
      scheduleChecks?: ScheduleCheck[] | "unavailable";
      /**
       * Actifs PG avant ce sync (même adapter).
       * Si `fetchedCount < previousActiveCount` : baisse de volume (cas A ou C) —
       * la sync réussit quand même ; signal d’investigation, pas de blocage.
       */
      previousActiveCount: number;
    }
  | {
      adapterId: string;
      status: "skipped";
      reason: "busy" | "lost_lease";
    }
  | {
      adapterId: string;
      status: "error";
      errorCode: SyncErrorCode;
    };

export type SyncEventSourceParams = SyncSource & {
  from: Date;
  to: Date;
  /** Horloge injectable — défaut `() => new Date()`. */
  now?: () => Date;
};

export type SyncEventSourcesParams = {
  sources: SyncSource[];
  from: Date;
  to: Date;
  now?: () => Date;
};
