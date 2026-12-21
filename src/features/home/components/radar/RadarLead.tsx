import Image from "next/image";
import { ArrowRight } from "lucide-react";
import {
  CardFavoriteActions,
  EventOpenControl,
  type HomeEventCardProps,
} from "@/components/event/EventCardInteractions";
import {
  AvailabilityBadgePill,
  CategoryBadge,
  EditorialBadgePill,
  resolveEventImageAlt,
} from "@/components/event/EventCardPresentation";
import { formatWhen } from "@/components/event/format-when";
import { resolveRadarPickReason } from "@/features/home/resolve-radar-pick-reason";

export function RadarLead({
  event,
  isFavorite = false,
  onToggleFavorite,
  carnetCount = 0,
  onOrganizeCarnets,
  onOpenDetail,
}: HomeEventCardProps) {
  const reason = resolveRadarPickReason(event);
  const place = [event.venue, event.city].filter(Boolean).join(" · ");

  return (
    <article className="group relative grid bg-foam text-ink md:grid-cols-5">
      <EventOpenControl
        event={event}
        surface="radar"
        onOpenDetail={onOpenDetail}
      />
      {event.image && (
        <div className="relative h-52 overflow-hidden bg-ink/10 md:col-span-2 md:h-auto md:min-h-80">
          <Image
            src={event.image}
            alt={resolveEventImageAlt(event)}
            fill
            sizes="(max-width: 767px) 100vw, (max-width: 1600px) 38vw, 580px"
            className="object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-[1.03]"
          />
        </div>
      )}
      <div
        className={
          event.image
            ? "order-first md:order-none md:col-span-3"
            : "md:col-span-5"
        }
      >
        <div className="mx-auto flex h-full max-w-3xl flex-col items-start justify-center p-5 md:p-8 lg:px-12">
          <div className="flex w-full items-center justify-between gap-3">
            <p className="flex items-center gap-3 text-xs font-medium uppercase tracking-[0.14em]">
              <span className="font-editorial text-2xl tracking-tight text-coral">
                01
              </span>
              Le choix Détour
            </p>
            <CardFavoriteActions
              event={event}
              isFavorite={isFavorite}
              onToggleFavorite={onToggleFavorite}
              carnetCount={carnetCount}
              onOrganizeCarnets={onOrganizeCarnets}
              className="relative z-[2] shrink-0"
            />
          </div>
          <h3 className="mt-3 max-w-full font-display text-3xl leading-[1.04] tracking-tight wrap-anywhere lg:text-[2.6rem]">
            {event.title}
          </h3>
          <p className="mt-3 text-sm font-semibold">{formatWhen(event)}</p>
          {place && (
            <p className="mt-1 text-sm text-cream-dim wrap-anywhere">{place}</p>
          )}
          <div className="mt-3 flex max-w-full flex-wrap items-center gap-2">
            <CategoryBadge event={event} />
            <EditorialBadgePill label={event.editorialBadge} tone="radar" />
            <AvailabilityBadgePill label={event.availabilityBadge} />
          </div>
          {reason && (
            <p className="mt-4 max-w-prose border-l-2 border-coral pl-4 text-[0.95rem] leading-6 text-cream-dim">
              {reason}
            </p>
          )}
          <span
            aria-hidden
            className="mt-5 inline-flex items-center gap-2 text-sm font-medium underline decoration-coral underline-offset-4"
          >
            Découvrir l’événement <ArrowRight className="size-4" />
          </span>
        </div>
      </div>
    </article>
  );
}
