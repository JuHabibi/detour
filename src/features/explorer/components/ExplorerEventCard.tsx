"use client";

import Image from "next/image";
import { remainingSessions } from "@/components/event/EventSchedule";
import { formatWhen } from "@/components/event/format-when";
import {
  CardFavoriteActions,
  EventOpenControl,
  type HomeEventCardProps,
} from "@/components/event/EventCardInteractions";
import {
  AvailabilityBadgePill,
  CategoryBadge,
  EditorialBadgePill,
  formatPrice,
  LocationLine,
  resolveEventImageAlt,
  resolveNoImageCardTone,
  resolveSignal,
} from "@/components/event/EventCardPresentation";
import {
  EventCalendarClockIcon,
  EventMapPinIcon,
} from "@/components/event/event-lucide-icons";
import { cn } from "@/lib/cn";

type ExplorerEventCardProps = HomeEventCardProps & {
  layout?: "grid" | "list";
  timeOnly?: boolean;
  /** En vue par date, seules les séances du groupe sont comptées. */
  sessionCount?: number;
};

export function ExplorerEventCard({
  event,
  isFavorite = false,
  onToggleFavorite,
  carnetCount = 0,
  onOrganizeCarnets,
  priority = false,
  onOpenDetail,
  layout = "grid",
  timeOnly = false,
  sessionCount,
}: ExplorerEventCardProps) {
  const list = layout === "list";
  const price = formatPrice(event.price);
  const when = timeOnly && event.time ? event.time : formatWhen(event);
  const signal = !event.image && resolveSignal(event);
  const sessions = sessionCount ?? remainingSessions(event)?.length ?? 0;
  const heading = (
    <>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <CategoryBadge event={event} />
        <AvailabilityBadgePill label={event.availabilityBadge} />
        <EditorialBadgePill label={event.editorialBadge} />
        {signal && <span className="text-xs text-sand">{signal}</span>}
      </div>
      <h3
        className={cn(
          "mt-2.5 line-clamp-2 font-display text-[1.16rem] font-semibold leading-[1.1] tracking-tight wrap-anywhere decoration-mint decoration-2 underline-offset-4 group-hover:underline",
          list ? "md:text-[1.4rem]" : "md:text-[1.52rem]",
        )}
      >
        {event.title}
      </h3>
    </>
  );

  return (
    <article
      className={cn(
        "group relative flex min-w-0 cursor-pointer text-ink",
        list
          ? "items-center gap-3 py-4.5 md:gap-5 md:py-6 md:pr-14"
          : "items-start gap-3.5 md:flex-col md:items-stretch md:gap-4.5",
        !event.image &&
          !list &&
          cn("min-h-[15.5rem] p-5", resolveNoImageCardTone(event).pastel),
      )}
    >
      <EventOpenControl
        event={event}
        surface="explorer"
        onOpenDetail={onOpenDetail}
      />
      {list && timeOnly && event.time && (
        <span className="hidden w-16 shrink-0 text-[15px] font-semibold tabular-nums md:block">
          {event.time}
        </span>
      )}
      {event.image && (
        <div
          className={cn(
            "relative shrink-0 overflow-hidden bg-ink-3",
            list
              ? "aspect-square w-16 md:w-24"
              : "aspect-[3/4] w-[28%] md:aspect-[16/10] md:w-full",
          )}
        >
          <Image
            key={event.image}
            src={event.image}
            alt={resolveEventImageAlt(event)}
            fill
            priority={priority}
            sizes={
              list
                ? "(max-width: 767px) 4rem, 6rem"
                : "(max-width: 767px) 28vw, (max-width: 1023px) 50vw, 23vw"
            }
            onLoad={({ currentTarget: image }) => {
              // Garder le texte des affiches verticales dans le cadre.
              image.dataset.poster = String(
                image.naturalHeight > image.naturalWidth,
              );
            }}
            className="object-cover object-center transition-transform duration-500 ease-out data-[poster=true]:object-contain motion-safe:group-hover:data-[poster=false]:scale-[1.03]"
          />
        </div>
      )}
      <div
        className={cn(
          "min-w-0 flex-1",
          list
            ? "md:grid md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] md:items-center md:gap-x-5"
            : "flex flex-col",
        )}
      >
        <div className="min-w-0 max-md:pr-9">
          {heading}
          {!event.image && event.description && !list && (
            <p className="mt-2 line-clamp-2 text-sm leading-6 text-cream-dim">
              {event.description}
            </p>
          )}
        </div>
        <div
          className={cn(
            "min-w-0 space-y-1 text-[13px] leading-snug text-cream-dim",
            list ? "mt-1.5 md:mt-0" : "mt-auto pt-2 md:space-y-1.5 md:pt-3",
          )}
        >
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 font-semibold md:gap-x-2.5 text-ink">
            <span
              className={cn(
                "inline-flex items-center gap-1.5",
                list && timeOnly && event.time && "md:hidden",
              )}
            >
              <EventCalendarClockIcon />
              {when}
            </span>
            {sessions > 1 && (
              <span className="text-xs font-medium text-sand">
                {sessions} séances
              </span>
            )}
          </p>
          {event.venue?.trim() && (
            <p className="flex items-center gap-1.5">
              <EventMapPinIcon />
              <span className="truncate">{event.venue}</span>
            </p>
          )}
          <div className="flex flex-wrap items-baseline gap-x-2.5">
            <LocationLine
              city={event.city}
              distanceKm={event.distanceKm}
              cityClassName="text-cream-dim"
              sepClassName="text-sand"
              distanceClassName="whitespace-nowrap text-sand"
            />
            {price && <p className="font-medium text-ink">{price}</p>}
          </div>
        </div>
        <CardFavoriteActions
          event={event}
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite}
          carnetCount={carnetCount}
          onOrganizeCarnets={onOrganizeCarnets}
          className="contents!"
          badgeClassName="relative z-[2] mt-2 self-start"
          heartClassName={cn(
            "absolute z-[2] rounded-full border-0 hover:bg-mint-soft [&>svg]:size-[18px]",
            list
              ? "top-2 right-0 md:top-1/2 md:-translate-y-1/2"
              : "-top-2 -right-2 md:top-2 md:right-2",
          )}
        />
      </div>
    </article>
  );
}
