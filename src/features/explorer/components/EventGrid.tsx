"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, LayoutGrid, List } from "lucide-react";
import { groupExplorerDays, type ExplorerDay } from "../explorer-days";
import { cn } from "@/lib/cn";
import { ExplorerEventCard } from "@/features/explorer/components/ExplorerEventCard";
import type { OpenEventDetailHandler } from "@/components/event/EventDetailModal";
import type { EventItem } from "@/data/types";

type EventGridProps = {
  resultTitle: string;
  city?: string | null;
  pending?: boolean;
  loadingMore?: boolean;
  failed?: boolean;
  onBroaden?: () => void;
  onClear?: () => void;
  /** Message empty state — oriente vers d’autres filtres. */
  emptyMessage?: string;
  toolbar?: ReactNode;
  events: EventItem[];
  /** Total filtré (avant « Voir plus ») — pour le compteur discret. */
  totalCount?: number;
  favorites: Set<string>;
  onToggleFavorite: (id: string) => void;
  carnetCounts?: Map<string, number>;
  onOrganizeCarnets?: (event: EventItem) => void;
  onOpenDetail?: OpenEventDetailHandler;
  onShowMore?: () => void;
};

const DEFAULT_EMPTY_MESSAGE =
  "Aucune sortie pour ces filtres. Essayez une autre période, ville ou catégorie.";

function DayHeading({ day }: { day: ExplorerDay }) {
  const { date } = day;
  return (
    <h2 className="sticky top-[calc(var(--detour-header-height,3.25rem)+var(--explorer-toolbar,0px))] z-10 self-start bg-paper py-3 font-display text-[1.35rem] font-medium leading-tight tracking-tight lg:bg-transparent lg:pt-5 lg:text-3xl">
      {date ? (
        <time dateTime={day.key}>
          <span className="lg:hidden">{day.label}</span>
          <span className="hidden lg:block">
            <span className="block font-sans text-xs font-medium uppercase tracking-[0.16em]">
              {date.weekday}
            </span>
            <span className="mt-2 inline-block bg-linear-to-b from-transparent from-65% via-mint-soft via-65% to-mint-soft px-1 text-[4rem] leading-[0.86] tracking-[-0.06em]">
              {date.day}
            </span>{" "}
            <span className="inline-block text-2xl leading-tight">
              {date.month}{" "}
              <span className="block font-sans text-xs tracking-normal text-sand">
                {date.year}
              </span>
            </span>
          </span>
        </time>
      ) : (
        day.label
      )}
    </h2>
  );
}

export function EventGrid({
  city,
  pending,
  loadingMore,
  failed,
  onBroaden,
  onClear,
  resultTitle,
  emptyMessage = DEFAULT_EMPTY_MESSAGE,
  toolbar,
  events,
  totalCount,
  favorites,
  onToggleFavorite,
  carnetCounts,
  onOrganizeCarnets,
  onOpenDetail,
  onShowMore,
}: EventGridProps) {
  const [byDay, setByDay] = useState(false);
  const toolbarRef = useRef<HTMLElement>(null);
  // Les filtres peuvent passer sur deux lignes suivant les sélections et le zoom.
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar || !byDay) return;
    const observer = new ResizeObserver(() => {
      bar.parentElement?.style.setProperty(
        "--explorer-toolbar",
        bar.offsetHeight + "px",
      );
    });
    observer.observe(bar);
    return () => observer.disconnect();
  }, [byDay]);
  const total = totalCount ?? events.length;
  const place = city ? `à ${city}` : "autour d’Orléans";
  const days = useMemo(
    () => (byDay ? groupExplorerDays(events) : []),
    [byDay, events],
  );

  function card(
    event: EventItem,
    priority: boolean,
    timeOnly = false,
    sessionCount?: number,
  ) {
    return (
      <ExplorerEventCard
        key={event.id}
        event={event}
        layout={byDay ? "list" : "grid"}
        timeOnly={timeOnly}
        priority={priority}
        sessionCount={sessionCount}
        isFavorite={favorites.has(event.id)}
        onToggleFavorite={onToggleFavorite}
        carnetCount={carnetCounts?.get(event.id) ?? 0}
        onOrganizeCarnets={onOrganizeCarnets}
        onOpenDetail={onOpenDetail}
      />
    );
  }

  return (
    <div id="explorer" className="scroll-mt-20">
      <header
        className="detour-shell flex items-center justify-between gap-2 pb-1.5 pt-6.5 md:pb-2.5 md:pt-10.5"
      >
        <div className="min-w-0">
          <h1 className="text-balance font-display text-[clamp(1.75rem,8.4vw,2.25rem)] font-medium leading-[1.08] tracking-[-0.048em] md:text-[clamp(2.75rem,3.8vw,3.5rem)]">
            <span className="explorer-period">{resultTitle.replace(/\.$/, "")}</span>
            <span className="text-coral" aria-hidden>
              .
            </span>
          </h1>
          <p
            className="mt-2 text-xs leading-snug text-sand md:text-[15px]"
            aria-live="polite"
          >
            {failed || (pending && total === 0) ? null : (
              <span className={cn("font-medium text-ink", pending && "invisible")}>
                {total} sortie{total > 1 ? "s" : ""}{" "}
              </span>
            )}
            {place}
          </p>
        </div>
        <div
          className="flex shrink-0 border border-ink/20 bg-foam"
          role="group"
          aria-label="Affichage"
        >
          {[
            { label: "Grille", Icon: LayoutGrid, list: false },
            { label: "Par date", Icon: List, list: true },
          ].map(({ label, Icon, list }) => (
            <button
              key={label}
              type="button"
              aria-pressed={byDay === list}
              title={label}
              onClick={() => setByDay(list)}
              className={cn(
                "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 md:px-4",
                byDay === list
                  ? "bg-ink text-foam"
                  : "text-ink hover:bg-sauge",
              )}
            >
              <Icon aria-hidden className="size-4" />
              <span className="sr-only md:not-sr-only">{label}</span>
            </button>
          ))}
        </div>
      </header>

      {toolbar ? (
        <section
          ref={toolbarRef}
          aria-label="Filtres d’exploration"
          className="sticky top-[var(--detour-header-height,3.25rem)] z-30 border-b border-line bg-paper/95 backdrop-blur-sm"
        >
          <div className="detour-shell pb-4.5 pt-3.5 md:pb-6.5 md:pt-4">
            {toolbar}
          </div>
        </section>
      ) : null}

      <section className="detour-decor detour-decor--explorer relative overflow-x-clip bg-foam">
        <div className="relative z-[1] detour-shell pb-2 pt-6 md:pt-9">
          {events.length === 0 ? (
            !pending &&
            !failed && (
              <div className="border-t border-ink/20 py-7">
                <p className="max-w-lg text-balance font-display text-2xl leading-snug">
                  {emptyMessage}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-medium">
                  {onBroaden && (
                    <button
                      type="button"
                      className="min-h-11 bg-ink px-5 text-foam hover:bg-mint hover:text-ink"
                      onClick={onBroaden}
                    >
                      Voir les sorties à venir
                    </button>
                  )}
                  {onClear && (
                    <button
                      type="button"
                      className="min-h-11 underline underline-offset-4"
                      onClick={onClear}
                    >
                      Effacer les critères
                    </button>
                  )}
                </div>
              </div>
            )
          ) : byDay ? (
            <div className="space-y-8">
              {days.map((day, dayIndex) => (
                <section
                  key={day.key}
                  className="border-t border-ink/60 lg:grid lg:grid-cols-[21%_1fr] lg:gap-6"
                >
                  <DayHeading day={day} />
                  <div className="min-w-0 divide-y divide-ink/15">
                    {day.events.map(({ event, sessionCount }, index) =>
                      card(
                        event,
                        dayIndex === 0 && index < 3,
                        day.key === event.date,
                        sessionCount,
                      ),
                    )}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-x-8 gap-y-6.5 md:grid-cols-2 md:gap-y-12.5 lg:grid-cols-4">
              {events.map((event, index) => card(event, index < 3))}
            </div>
          )}

          {onShowMore ? (
            <div className="mt-10 flex flex-col items-center gap-3 md:mt-12">
              <p className="text-xs text-sand">
                {events.length} sur {total} sorties
              </p>
              <button
                type="button"
                className="inline-flex min-h-11 items-center gap-3 bg-mint px-6 text-sm font-medium text-ink transition-colors hover:bg-ink hover:text-foam"
                disabled={pending || loadingMore}
                onClick={onShowMore}
              >
                Voir plus <ArrowDown aria-hidden className="size-4" />
              </button>
            </div>
          ) : null}
        </div>

        <div
          aria-hidden
          className="pointer-events-none relative z-[1] mt-6 flex justify-end md:mt-8 lg:mt-10"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- décor PNG alpha hors LCP */}
          <img
            src="/images/editorial/explorer-bike-overlay.png"
            alt=""
            width={737}
            height={405}
            loading="lazy"
            decoding="async"
            className="detour-overlay detour-overlay--explorer-bike"
          />
        </div>
      </section>
    </div>
  );
}
