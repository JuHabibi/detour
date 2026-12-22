import { CalendarPlus } from "lucide-react";
import type { EventItem } from "@/data/types";
import { calendarSessionKey, eventCalendarPath } from "@/domain/calendar/build-event-calendar";
import type { EventOccurrence } from "@/domain/events/event";
import { cn } from "@/lib/cn";
import { eventPublicPath } from "@/lib/event-public-path";
import { accountLoginHref, accountSignupHref } from "@/lib/safe-account-next-path";

type ScheduleEvent = Pick<EventItem, "id" | "occurrences" | "startAt" | "endAt">;

export function remainingSessions(event: ScheduleEvent, now = new Date()) {
  return event.occurrences?.filter((o) => Date.parse(o.endAt) > now.getTime());
}

export function EventSchedule({
  event,
  canExportCalendar = false,
  windowed = false,
}: {
  event: ScheduleEvent;
  /** null tant que la session du compte est en cours de chargement. */
  canExportCalendar?: boolean | null;
  windowed?: boolean;
}) {
  const sessions = remainingSessions(event);
  if (!sessions?.length) return null;
  // Une liste filtrée (Explorer, Frise) peut ne contenir qu'une séance de la série.
  if (sessions.length === 1) {
    if (canExportCalendar === null) return null;
    if (!canExportCalendar) return <CalendarAccountLinks eventId={event.id} />;
    return (
      <a
        href={eventCalendarPath(event.id, sessions[0])}
        className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink underline decoration-mint decoration-2 underline-offset-4 hover:decoration-coral"
      >
        <CalendarPlus aria-hidden className="size-4" />
        Ajouter à mon agenda
      </a>
    );
  }
  return (
    <SessionPicker
      event={event}
      sessions={sessions}
      windowed={windowed}
      canExportCalendar={canExportCalendar}
    />
  );
}

function CalendarAccountLinks({ eventId }: { eventId: string }) {
  const next = eventPublicPath(eventId);
  const linkClass =
    "inline-flex min-h-11 items-center font-medium underline decoration-mint decoration-2 underline-offset-4 hover:decoration-coral";
  return (
    <div className="mt-3 text-sm text-ink">
      <p className="flex items-center gap-2">
        <CalendarPlus aria-hidden className="size-4 shrink-0" />
        Ajoutez une séance à votre agenda avec un compte Détour.
      </p>
      <div className="flex flex-wrap gap-x-5">
        <a href={accountSignupHref(next)} className={linkClass}>
          Créer mon compte
        </a>
        <a href={accountLoginHref(next)} className={linkClass}>
          Se connecter
        </a>
      </div>
    </div>
  );
}

export function SessionPicker({
  event,
  sessions,
  canExportCalendar,
  compact = false,
  windowed = false,
}: {
  event: ScheduleEvent;
  sessions: EventOccurrence[];
  canExportCalendar: boolean | null;
  compact?: boolean;
  windowed?: boolean;
}) {
  const summary = windowed
    ? `Voir les ${sessions.length} séances de cette période`
    : `Voir les ${sessions.length} séances`;

  return (
    <details
      className={cn(
        "min-w-0 text-sm text-ink",
        compact ? "mt-2" : "mt-4 border-t border-line/70 pt-1",
      )}
    >
      <summary className="cursor-pointer py-3 font-medium underline decoration-mint decoration-2 underline-offset-4 hover:decoration-coral">
        {compact ? "Choisir une séance" : summary}
      </summary>
      {canExportCalendar ? (
        <SessionExport event={event} sessions={sessions} compact={compact} windowed={windowed} />
      ) : (
        <>
          <ul className={listClass}>
            {sessions.map((session) => (
              <li key={calendarSessionKey(session)} className="px-2.5 py-3">
                <SessionLabel session={session} />
              </li>
            ))}
          </ul>
          {canExportCalendar === false && <CalendarAccountLinks eventId={event.id} />}
        </>
      )}
    </details>
  );
}

const listClass =
  "max-h-80 divide-y divide-line/70 overflow-y-auto overscroll-contain border-y border-line/70";

function SessionExport({
  event,
  sessions,
  compact,
  windowed,
}: {
  event: ScheduleEvent;
  sessions: EventOccurrence[];
  compact: boolean;
  windowed: boolean;
}) {
  const selected =
    sessions.find(
      (session) =>
        session.startAt === event.startAt && (!event.endAt || session.endAt === event.endAt),
    ) ?? sessions[0];
  const path = eventCalendarPath(event.id);
  return (
    <>
      <form method="get" action={path} key={path + calendarSessionKey(selected)}>
        <fieldset className="min-w-0">
          <legend className="mb-2 text-xs text-sand">
            {compact ? "Ajouter à mon agenda" : "Choisir une séance pour mon agenda"}
          </legend>
          <div className={listClass}>
            {sessions.map((session) => {
              const key = calendarSessionKey(session);
              return (
                <label
                  key={key}
                  className="flex min-h-12 cursor-pointer items-center gap-3 px-2.5 py-2 hover:bg-mint-soft/50 has-checked:bg-mint-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2"
                >
                  <input
                    type="radio"
                    name="session"
                    value={key}
                    defaultChecked={session === selected}
                    required
                    className="size-4 shrink-0 accent-ink"
                  />
                  <SessionLabel session={session} />
                </label>
              );
            })}
          </div>
        </fieldset>
        <button
          type="submit"
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 bg-ink px-2 py-2 text-xs font-medium text-foam min-[375px]:text-sm transition-colors hover:bg-mint hover:text-ink"
        >
          <CalendarPlus aria-hidden className="size-4 shrink-0" />
          {compact ? "Ajouter cette séance" : "Ajouter cette séance à mon agenda"}
        </button>
      </form>
      <a
        href={path}
        className="flex min-h-11 items-center justify-center py-2 text-center text-xs text-ink underline decoration-line underline-offset-4 hover:decoration-coral"
      >
        {windowed
          ? "Ajouter toutes les séances à venir, même hors période"
          : "Ajouter toutes les séances à venir"}
      </a>
    </>
  );
}

const date = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});
const time = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  hour: "2-digit",
  minute: "2-digit",
});

function SessionLabel({ session }: { session: EventOccurrence }) {
  const { startAt, endAt, allDay } = session;
  const start = Date.parse(startAt);
  const end = Date.parse(endAt) - (allDay ? 1 : 0);
  const sameDay = date.format(start) === date.format(end);
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
      <time dateTime={startAt} className="font-medium">
        {date.format(start)}
        {!allDay && !sameDay && ` · ${time.format(start)}`}
      </time>
      {sameDay && !allDay ? (
        <span className="tabular-nums">
          {time.format(start)}
          {end > start && (
            <>
              {" "}
              – <time dateTime={endAt}>{time.format(end)}</time>
            </>
          )}
        </span>
      ) : !sameDay ? (
        <time dateTime={endAt}>
          – {date.format(end)}
          {!allDay && ` · ${time.format(end)}`}
        </time>
      ) : null}
    </span>
  );
}
