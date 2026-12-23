import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight } from "lucide-react";
import { CITY } from "@/config/city";

export function HeroFilters({ hasSelection }: { hasSelection: boolean }) {
  const Icon = hasSelection ? ArrowDown : ArrowRight;

  return (
    <section className="grid overflow-hidden bg-paper md:grid-cols-2">
      <div className="@container flex flex-col justify-center w-full justify-self-end py-8 pl-[var(--detour-gutter)] pr-5 md:max-w-[calc(var(--detour-shell-max)/2)] md:py-14 md:pr-8">
        <p className="text-[11px] font-medium uppercase tracking-[0.24em] text-sand">
          Radar culturel · {CITY}
        </p>
        <h1 className="mt-3 max-w-[16ch] text-balance font-display text-[2.25rem] leading-[1.02] tracking-tight text-ink md:text-[2.75rem] lg:text-[3.5rem]">
          Les sorties qui valent le détour.
        </h1>
        <p className="mt-3 max-w-md text-[0.95rem] leading-6 text-cream-dim">
          À Orléans et alentour, des rendez-vous à découvrir avant qu’il ne soit
          trop tard.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-1 @max-[340px]:gap-x-3 @max-[310px]:[&_svg]:hidden">
          <Link
            href={hasSelection ? "#detour" : "/explorer"}
            className="inline-flex min-h-11 items-center gap-2 bg-ink px-4 @max-[340px]:px-3 text-sm font-medium text-paper hover:bg-coral hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
          >
            {hasSelection ? "Voir la sélection" : "Explorer les sorties"}
            <Icon aria-hidden className="size-4" />
          </Link>
          <Link
            href="/orleans/ce-week-end"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink underline decoration-coral underline-offset-4 hover:decoration-ink"
          >
            Ce week-end <ArrowRight aria-hidden className="size-4 @max-[340px]:hidden" />
          </Link>
        </div>
      </div>
      <div
        aria-hidden
        className="relative h-36 overflow-hidden bg-[#7ab69a] max-[360px]:h-24 sm:h-44 md:h-auto md:min-h-72"
      >
        {/* Ancrer le personnage en bas sans agrandir l'image avec le texte. */}
        <div className="absolute bottom-0 left-1/2 md:left-[min(50%,calc(var(--detour-shell-max)/4))] h-full md:h-[calc(100%-3rem)] aspect-[5/3] max-w-full -translate-x-1/2 md:[mask-image:linear-gradient(to_bottom,transparent,black_1rem)]">
          <Image
            src="/new-detour-hero.jpg"
            alt=""
            fill
            loading="eager"
            fetchPriority="high"
            sizes="(max-width: 639px) 240px, (max-width: 767px) 294px, (max-width: 1100px) 50vw, 560px"
            className="object-cover object-top contrast-[0.96] saturate-[0.92] [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]"
          />
        </div>
        <div className="absolute inset-0 bg-mint/10 mix-blend-multiply" />
        <div className="absolute inset-y-0 left-0 hidden w-20 bg-gradient-to-r from-paper to-transparent md:block lg:w-24" />
      </div>
    </section>
  );
}
