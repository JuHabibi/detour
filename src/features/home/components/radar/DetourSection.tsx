import { RadarLead } from "./RadarLead";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { FeaturedEventsCarousel } from "@/features/home/components/radar/FeaturedEventsCarousel";
import { DETOUR_SECTION_EDITORIAL_LINE } from "@/features/home/editorial-badge-copy";
import { EVENT_META_ICON_STROKE } from "@/components/event/event-lucide-icons";
import type { OpenEventDetailHandler } from "@/components/event/EventDetailModal";
import type { EventItem } from "@/data/types";

type DetourSectionProps = {
  events: EventItem[];
  favorites: Set<string>;
  onToggleFavorite: (id: string) => void;
  carnetCounts?: Map<string, number>;
  onOrganizeCarnets?: (event: EventItem) => void;
  onOpenDetail?: OpenEventDetailHandler;
};

export function DetourSection({
  events,
  favorites,
  onToggleFavorite,
  carnetCounts,
  onOrganizeCarnets,
  onOpenDetail,
}: DetourSectionProps) {
  const [lead, ...remaining] = events;
  if (!lead) return null;

  return (
    <section
      id="detour"
      data-radar-ids={encodeURIComponent(
        JSON.stringify(events.map((event) => event.id)),
      ).replaceAll("'", "%27")}
      className="detour-decor detour-decor--radar relative scroll-mt-20 overflow-x-clip bg-mint"
    >
      <link
        rel="preload"
        as="image"
        href="/images/editorial/radar-paper-texture-sauge.webp"
        fetchPriority="high"
      />
      <div className="relative z-[1] mx-auto max-w-[var(--detour-shell-max)] px-5 pb-7 pt-6 md:px-10 md:pb-[5.5rem] md:pt-8 lg:px-16 lg:pt-9 2xl:px-20 2xl:pb-24 2xl:pt-10 min-[1920px]:px-24">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-x-8 gap-y-2 md:mb-6">
          <h2 className="font-display text-[1.85rem] leading-[1.02] tracking-tight text-ink md:text-[2.75rem] lg:text-[3.125rem] 2xl:text-[3.35rem]">
            À repérer maintenant
          </h2>
          <p className="max-w-md text-sm leading-5 text-ink/80 max-sm:sr-only">
            {DETOUR_SECTION_EDITORIAL_LINE}
          </p>
        </div>

        <RadarLead
          event={lead}
          isFavorite={favorites.has(lead.id)}
          onToggleFavorite={onToggleFavorite}
          carnetCount={carnetCounts?.get(lead.id)}
          onOrganizeCarnets={onOrganizeCarnets}
          onOpenDetail={onOpenDetail}
        />

        {remaining.length > 0 && (
          <div className="mt-6 md:mt-8">
            <FeaturedEventsCarousel
              events={remaining}
              startRank={2}
              favorites={favorites}
              onToggleFavorite={onToggleFavorite}
              carnetCounts={carnetCounts}
              onOrganizeCarnets={onOrganizeCarnets}
              onOpenDetail={onOpenDetail}
            />
          </div>
        )}

        <div className="mt-8 max-w-lg md:mt-9">
          <p className="text-sm leading-6 text-ink/70 md:text-[0.95rem]">
            Envie d’explorer davantage&nbsp;?
          </p>
          <Link
            href="/explorer"
            className="mt-3.5 inline-flex min-h-11 items-center gap-2.5 border border-ink/25 bg-foam px-4 text-[12px] font-medium uppercase tracking-[0.1em] text-ink transition-colors hover:border-ink hover:bg-ink hover:text-foam focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Explorer toutes les sorties
            <ArrowRight
              aria-hidden
              className="size-3.5 shrink-0"
              strokeWidth={EVENT_META_ICON_STROKE}
            />
          </Link>
        </div>
      </div>
    </section>
  );
}
