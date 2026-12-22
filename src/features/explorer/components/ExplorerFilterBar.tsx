"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronDown, MapPin, Search, Ticket } from "lucide-react";
import { categories, explorerTypeCategories } from "@/config/event-categories";
import type { CategoryId } from "@/data/types";
import {
  EXPLORER_AUDIENCE_JEUNE_PUBLIC,
  type ExplorerAudienceId,
} from "@/domain/events/audience-jeune-public";
import { V1_COMMUNES, type V1Commune } from "@/domain/geo/v1-communes";
import type { WhenFilter } from "@/domain/time/when-filter";
import { EXPLORER_URL_DEFAULTS } from "@/features/explorer/explorer-url-state";
import { explorerPeriodTriggerLabel } from "@/features/explorer/explorer-period-copy";
import { ExplorerWhenPanel } from "@/features/explorer/components/ExplorerWhenPanel";
import { EVENT_META_ICON_STROKE } from "@/components/event/event-lucide-icons";
import { useStackedDialogLifecycle } from "@/lib/use-stacked-dialog-lifecycle";
import { cn } from "@/lib/cn";

/** Sauge foncée — lisible sur foam, alignée palette mint/sauge. */
const ICON_SAGE = "text-[#5a7564]";
const ICON_TERRACOTTA = "text-terracotta";

type PanelId = "when" | "where" | "what";

type ExplorerFilterBarProps = {
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  when: WhenFilter;
  from: string | null;
  to: string | null;
  onPresetChange: (when: Exclude<WhenFilter, "range">) => void;
  onRangeApply: (from: string, to: string) => void;
  city: V1Commune | null;
  onCityChange: (value: V1Commune | null) => void;
  category: CategoryId;
  onCategoryChange: (value: CategoryId) => void;
  audience: ExplorerAudienceId | null;
  onAudienceChange: (value: ExplorerAudienceId | null) => void;
};

const CITY_OPTIONS: { id: string; label: string }[] = [
  { id: "", label: "Toutes les villes" },
  ...V1_COMMUNES.map((commune) => ({ id: commune, label: commune })),
];

const PANEL_GAP = 8;
const VIEWPORT_PAD = 8;

function useIsCompactViewport() {
  const [compact, setCompact] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(max-width: 767px)").matches
      : false,
  );

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const sync = () => setCompact(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  return compact;
}

/** Largeurs adaptées au contenu (indépendantes de la largeur du déclencheur). */
function preferredPanelWidth(panel: PanelId): number {
  const max = Math.max(240, window.innerWidth - VIEWPORT_PAD * 2);
  if (panel === "when") return Math.min(512, max);
  if (panel === "where") return Math.min(280, max);
  return Math.min(320, max);
}

function FilterTrigger({
  compactValue,
  label,
  value,
  open,
  active,
  controlsId,
  onClick,
  triggerRef,
  icon,
  iconClassName,
}: {
  compactValue?: string;
  label: string;
  value: string;
  open: boolean;
  /** Filtre hors défaut (sélection réelle). */
  active: boolean;
  controlsId: string;
  onClick: () => void;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  icon: ReactNode;
  /** Teinte icône au repos (sauge / terracotta). */
  iconClassName: string;
}) {
  return (
    <button
      ref={triggerRef}
      type="button"
      aria-expanded={open}
      aria-controls={controlsId}
      aria-haspopup="dialog"
      aria-pressed={active}
      title={`${label} ${value}`}
      onClick={onClick}
      aria-label={`${label} ${value}`}
      className={cn(
        "flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1 px-1 py-1.5 text-left transition-colors md:min-h-13.5 md:justify-start md:gap-2 md:px-2 lg:gap-3 lg:px-5",
        "focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2",
        open
          ? "bg-ink text-foam"
          : active
            ? "bg-mint/15 text-ink hover:bg-sauge"
            : "text-ink hover:bg-paper",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "hidden shrink-0 lg:block",
          open ? "text-foam" : iconClassName,
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 text-center md:text-left">
        <span
          className={cn(
            "hidden text-[10px] font-medium uppercase tracking-[0.14em] md:block",
            open ? "text-foam/80" : "text-sand",
          )}
        >
          {label}
        </span>
        <span className="block text-[12px] font-medium leading-tight wrap-anywhere md:mt-0.5 md:text-[13px]">
          {compactValue ? (
            <>
              <span className="md:hidden">{compactValue}</span>
              <span className="hidden md:inline">{value}</span>
            </>
          ) : (
            value
          )}
        </span>
      </span>
      <ChevronDown
        aria-hidden
        className={cn(
          "size-3 shrink-0 md:ml-auto md:size-4",
          open && "rotate-180",
        )}
      />
    </button>
  );
}

/** Navigation clavier listbox (flèches / Home / End) — un seul tab stop actif. */
function handleListboxOptionKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
  const { key } = event;
  if (
    key !== "ArrowDown" &&
    key !== "ArrowUp" &&
    key !== "Home" &&
    key !== "End"
  ) {
    return;
  }
  const current = event.currentTarget;
  const listbox = current.closest('[role="listbox"]');
  if (!listbox) return;
  const options = Array.from(
    listbox.querySelectorAll<HTMLElement>('[role="option"]'),
  );
  const index = options.indexOf(current);
  if (index < 0 || options.length === 0) return;

  event.preventDefault();
  let nextIndex = index;
  if (key === "ArrowDown") nextIndex = Math.min(index + 1, options.length - 1);
  if (key === "ArrowUp") nextIndex = Math.max(index - 1, 0);
  if (key === "Home") nextIndex = 0;
  if (key === "End") nextIndex = options.length - 1;

  const next = options[nextIndex];
  if (!next || next === current) return;
  for (const option of options) {
    option.tabIndex = option === next ? 0 : -1;
  }
  next.focus();
}

function CityPanel({
  city,
  onCityChange,
  initialFocusRef,
}: {
  city: V1Commune | null;
  onCityChange: (value: V1Commune | null) => void;
  initialFocusRef?: RefObject<HTMLButtonElement | null>;
}) {
  const selectedIndex = Math.max(
    0,
    CITY_OPTIONS.findIndex((option) => (city ?? "") === option.id),
  );

  return (
    <div role="listbox" aria-label="Ville" className="max-h-72 overflow-y-auto">
      {CITY_OPTIONS.map((option, index) => {
        const active = (city ?? "") === option.id;
        return (
          <button
            key={option.id || "all"}
            ref={index === selectedIndex ? initialFocusRef : undefined}
            type="button"
            role="option"
            aria-selected={active}
            tabIndex={index === selectedIndex ? 0 : -1}
            onKeyDown={handleListboxOptionKeyDown}
            onClick={() =>
              onCityChange(option.id === "" ? null : (option.id as V1Commune))
            }
            className={cn(
              "flex min-h-10 w-full items-center justify-between px-3 py-2 text-left text-[13px] transition-colors",
              "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ink",
              active ? "bg-ink text-foam" : "text-ink hover:bg-mint-soft",
            )}
          >
            <span className="truncate">{option.label}</span>
            {active ? <span aria-hidden>·</span> : null}
          </button>
        );
      })}
    </div>
  );
}

function CategoryPanel({
  category,
  onCategoryChange,
  audience,
  onAudienceChange,
  initialFocusRef,
}: {
  category: CategoryId;
  onCategoryChange: (value: CategoryId) => void;
  audience: ExplorerAudienceId | null;
  onAudienceChange: (value: ExplorerAudienceId | null) => void;
  initialFocusRef?: RefObject<HTMLButtonElement | null>;
}) {
  const historicJeunePublic = category === "Jeune public";
  const selectedIndex = Math.max(
    0,
    explorerTypeCategories.findIndex((item) => item.id === category),
  );
  const kidsActive = audience === EXPLORER_AUDIENCE_JEUNE_PUBLIC;

  return (
    // Public ancré en bas (hors scroll) : toujours visible sans chercher.
    <div className="flex h-full max-h-[min(28rem,70vh)] flex-col">
      {historicJeunePublic ? (
        <div className="shrink-0 border-b border-line px-3 py-2.5">
          <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-sand">
            Filtre historique
          </p>
          <div className="mt-1.5 flex items-center justify-between gap-3">
            <p className="min-w-0 text-[13px] text-ink">
              Type « Jeune public »
              <span className="mt-0.5 block text-[11px] text-sand">
                Lien enregistré — résultats inchangés. Pour la jeunesse,
                préférer « Sorties pour enfants et ados ».
              </span>
            </p>
            <button
              type="button"
              className="shrink-0 text-[12px] text-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ink"
              onClick={() => onCategoryChange("tout")}
            >
              Effacer
            </button>
          </div>
        </div>
      ) : null}

      <div
        role="listbox"
        aria-label="Type de sortie"
        className="min-h-0 flex-1 overflow-y-auto"
      >
        <p className="px-3 pb-1 pt-2 text-[10px] font-medium uppercase tracking-[0.14em] text-sand">
          Type de sortie
        </p>
        {explorerTypeCategories.map((item, index) => {
          const active = item.id === category;
          return (
            <button
              key={item.id}
              ref={
                !historicJeunePublic && index === selectedIndex
                  ? initialFocusRef
                  : undefined
              }
              type="button"
              role="option"
              aria-selected={active}
              tabIndex={
                !historicJeunePublic && index === selectedIndex ? 0 : -1
              }
              onKeyDown={handleListboxOptionKeyDown}
              onClick={() => onCategoryChange(item.id)}
              className={cn(
                "flex min-h-10 w-full items-center justify-between gap-3 px-3 py-2 text-left text-[13px] transition-colors",
                "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ink",
                active ? "bg-ink text-foam" : "text-ink hover:bg-mint-soft",
              )}
            >
              <span className="min-w-0 truncate">{item.label}</span>
              {active ? <span aria-hidden>·</span> : null}
            </button>
          );
        })}
      </div>

      <div className="shrink-0 border-t border-line bg-paper px-3 py-2.5">
        <p className="pb-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-sand">
          Public
        </p>
        <button
          ref={historicJeunePublic ? initialFocusRef : undefined}
          type="button"
          aria-pressed={kidsActive}
          onClick={() =>
            onAudienceChange(kidsActive ? null : EXPLORER_AUDIENCE_JEUNE_PUBLIC)
          }
          className={cn(
            "flex min-h-10 w-full items-center justify-between gap-3 px-0 py-1 text-left text-[13px] transition-colors",
            "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ink",
            kidsActive ? "text-ink" : "text-ink hover:text-sand",
          )}
        >
          <span className="min-w-0 font-medium">
            Sorties pour enfants et ados
          </span>
          <span
            aria-hidden
            className={cn(
              "flex size-4 shrink-0 items-center justify-center border text-[10px]",
              kidsActive
                ? "border-ink bg-ink text-foam"
                : "border-line bg-foam text-transparent",
            )}
          >
            ✓
          </span>
        </button>
      </div>
    </div>
  );
}

function whatTriggerValue(
  category: CategoryId,
  audience: ExplorerAudienceId | null,
): string {
  const categoryLabel =
    categories.find((item) => item.id === category)?.label ?? "Tout";
  const kids = audience === EXPLORER_AUDIENCE_JEUNE_PUBLIC;
  if (kids) {
    const typeShort = category === "tout" ? "Tout" : categoryLabel;
    return `${typeShort} · Jeunesse`;
  }
  return categoryLabel;
}

function MobileFilterSheet({
  title,
  panelId,
  onClose,
  returnFocusTo,
  children,
}: {
  title: string;
  panelId: string;
  onClose: () => void;
  returnFocusTo: HTMLElement | null;
  children: (initialFocusRef: RefObject<HTMLButtonElement | null>) => ReactNode;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelFocusRef = useRef<HTMLButtonElement>(null);

  useStackedDialogLifecycle({
    onClose,
    initialFocusRef: panelFocusRef,
    returnFocusTo,
  });

  return createPortal(
    <div className="fixed inset-0 z-[80]">
      <button
        type="button"
        aria-label="Fermer le filtre"
        className="absolute inset-0 bg-ink/35"
        onClick={onClose}
      />
      <div
        id={panelId}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto border-t border-line bg-paper px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_40px_rgb(17_17_17/16%)]"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-sand">
            {title}
          </p>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="inline-flex min-h-9 items-center px-2 text-[12px] font-medium text-sand underline decoration-line underline-offset-4 hover:text-ink"
          >
            Fermer
          </button>
        </div>
        {children(panelFocusRef)}
      </div>
    </div>,
    document.body,
  );
}

/** Popover desktop : portal fixed, ancré au déclencheur, anti-clipping viewport. */
function DesktopFilterPopover({
  panelId,
  title,
  panel,
  triggerRef,
  panelRef,
  onClose,
  children,
}: {
  panelId: string;
  title: string;
  panel: PanelId;
  triggerRef: RefObject<HTMLButtonElement | null>;
  panelRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  children: ReactNode;
}) {
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  useLayoutEffect(() => {
    function place() {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const width = preferredPanelWidth(panel);

      // Ancrage au déclencheur : aligné à gauche, bascule à droite si dépasse.
      let left = rect.left;
      if (left + width > window.innerWidth - VIEWPORT_PAD) {
        left = rect.right - width;
      }
      if (left < VIEWPORT_PAD) left = VIEWPORT_PAD;
      if (left + width > window.innerWidth - VIEWPORT_PAD) {
        left = window.innerWidth - VIEWPORT_PAD - width;
      }

      // Toujours sous le déclencheur ; scroll interne si le contenu dépasse.
      const top = rect.bottom + PANEL_GAP;
      const maxHeight = Math.max(180, window.innerHeight - top - VIEWPORT_PAD);

      setCoords({ top, left, width, maxHeight });
    }

    place();
    const raf = window.requestAnimationFrame(place);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [panel, triggerRef, panelRef]);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      onClose();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
      triggerRef.current?.focus();
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose, panelRef, triggerRef]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={panelRef}
      id={panelId}
      role="dialog"
      aria-label={title}
      style={
        coords
          ? {
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              maxHeight: coords.maxHeight,
            }
          : { position: "fixed", top: 0, left: 0, visibility: "hidden" }
      }
      className={cn(
        "z-[70] border border-line bg-paper p-3 shadow-[0_12px_40px_rgb(17_17_17/12%)]",
        // Quoi : Public ancré — le scroll reste dans la liste des types.
        panel === "what" ? "flex flex-col overflow-hidden" : "overflow-y-auto",
      )}
    >
      {panel === "what" ? (
        <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
      ) : (
        children
      )}
    </div>,
    document.body,
  );
}

export function ExplorerFilterBar({
  searchInput,
  onSearchInputChange,
  when,
  from,
  to,
  onPresetChange,
  onRangeApply,
  city,
  onCityChange,
  category,
  onCategoryChange,
  audience,
  onAudienceChange,
}: ExplorerFilterBarProps) {
  const baseId = useId();
  const whenPanelId = `${baseId}-when`;
  const wherePanelId = `${baseId}-where`;
  const whatPanelId = `${baseId}-what`;
  const whenTriggerRef = useRef<HTMLButtonElement>(null);
  const whereTriggerRef = useRef<HTMLButtonElement>(null);
  const whatTriggerRef = useRef<HTMLButtonElement>(null);
  const desktopPanelRef = useRef<HTMLDivElement>(null);
  const [openPanel, setOpenPanel] = useState<PanelId | null>(null);
  /** Capturé à l’ouverture (handler) — pas de lecture de ref pendant le rendu. */
  const [returnFocusTo, setReturnFocusTo] = useState<HTMLElement | null>(null);
  const compact = useIsCompactViewport();

  const whenLabel = explorerPeriodTriggerLabel(when, from, to);
  const cityLabel =
    CITY_OPTIONS.find((option) => option.id === (city ?? ""))?.label ??
    "Toutes les villes";
  const categoryLabel = whatTriggerValue(category, audience);

  const whenActive = when !== EXPLORER_URL_DEFAULTS.when;
  const whereActive = city != null;
  const whatActive =
    category !== EXPLORER_URL_DEFAULTS.category ||
    audience === EXPLORER_AUDIENCE_JEUNE_PUBLIC;

  function triggerRefFor(panel: PanelId) {
    if (panel === "when") return whenTriggerRef;
    if (panel === "where") return whereTriggerRef;
    return whatTriggerRef;
  }

  function togglePanel(panel: PanelId) {
    if (openPanel === panel) {
      setOpenPanel(null);
      return;
    }
    setReturnFocusTo(triggerRefFor(panel).current);
    setOpenPanel(panel);
  }

  function closePanel() {
    setOpenPanel(null);
  }

  const activePanelId =
    openPanel === "when"
      ? whenPanelId
      : openPanel === "where"
        ? wherePanelId
        : openPanel === "what"
          ? whatPanelId
          : undefined;

  const activeTriggerRef = openPanel
    ? triggerRefFor(openPanel)
    : whenTriggerRef;

  function renderPanelBody(
    initialFocusRef?: RefObject<HTMLButtonElement | null>,
  ) {
    if (openPanel === "when") {
      return (
        <ExplorerWhenPanel
          when={when}
          from={from}
          to={to}
          initialFocusRef={initialFocusRef}
          onPresetChange={(value) => {
            onPresetChange(value);
            closePanel();
          }}
          onRangeApply={(nextFrom, nextTo) => {
            onRangeApply(nextFrom, nextTo);
            closePanel();
          }}
        />
      );
    }
    if (openPanel === "where") {
      return (
        <CityPanel
          city={city}
          initialFocusRef={initialFocusRef}
          onCityChange={(value) => {
            onCityChange(value);
            closePanel();
          }}
        />
      );
    }
    if (openPanel === "what") {
      return (
        <CategoryPanel
          category={category}
          audience={audience}
          initialFocusRef={initialFocusRef}
          onAudienceChange={onAudienceChange}
          onCategoryChange={(value) => {
            onCategoryChange(value);
            closePanel();
          }}
        />
      );
    }
    return null;
  }

  const panelTitle =
    openPanel === "when"
      ? "Quand ?"
      : openPanel === "where"
        ? "Où ?"
        : openPanel === "what"
          ? "Quoi ?"
          : "";

  return (
    <div className="relative grid min-w-0 grid-cols-1 border border-ink/20 bg-foam md:grid-cols-[minmax(0,1.5fr)_minmax(0,3fr)]">
      <label className="relative flex min-w-0 items-center border-b border-line md:border-r md:border-b-0">
        <span className="sr-only">Recherche</span>
        <Search
          aria-hidden
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-sand"
          strokeWidth={EVENT_META_ICON_STROKE}
        />
        <input
          type="search"
          value={searchInput}
          onChange={(event) => onSearchInputChange(event.target.value)}
          placeholder="Événement, lieu…"
          className="h-full min-h-11 w-full min-w-0 bg-transparent py-0 pl-10 pr-3.5 text-base text-ink placeholder:text-[13px] placeholder:text-sand focus:outline-2 focus:-outline-offset-2 md:min-h-13.5 md:text-sm"
        />
      </label>

      <div
        role="group"
        aria-label="Filtres d’exploration"
        className="flex min-w-0 divide-x divide-line max-md:[&>button:first-child]:grow-[1.5]"
      >
        <FilterTrigger
          label="Quand ?"
          value={whenLabel}
          open={openPanel === "when"}
          active={whenActive}
          controlsId={whenPanelId}
          triggerRef={whenTriggerRef}
          onClick={() => togglePanel("when")}
          iconClassName={ICON_SAGE}
          icon={
            <Calendar className="size-4" strokeWidth={EVENT_META_ICON_STROKE} />
          }
        />
        <FilterTrigger
          label="Où ?"
          compactValue={!whereActive ? "Où ?" : undefined}
          value={cityLabel}
          open={openPanel === "where"}
          active={whereActive}
          controlsId={wherePanelId}
          triggerRef={whereTriggerRef}
          onClick={() => togglePanel("where")}
          iconClassName={ICON_TERRACOTTA}
          icon={
            <MapPin className="size-4" strokeWidth={EVENT_META_ICON_STROKE} />
          }
        />
        <FilterTrigger
          label="Quoi ?"
          compactValue={!whatActive ? "Quoi ?" : undefined}
          value={categoryLabel}
          open={openPanel === "what"}
          active={whatActive}
          controlsId={whatPanelId}
          triggerRef={whatTriggerRef}
          onClick={() => togglePanel("what")}
          iconClassName={ICON_SAGE}
          icon={
            <Ticket className="size-4" strokeWidth={EVENT_META_ICON_STROKE} />
          }
        />
      </div>

      {openPanel && !compact ? (
        <DesktopFilterPopover
          panelId={activePanelId!}
          title={panelTitle}
          panel={openPanel}
          triggerRef={activeTriggerRef}
          panelRef={desktopPanelRef}
          onClose={closePanel}
        >
          {renderPanelBody()}
        </DesktopFilterPopover>
      ) : null}

      {openPanel && compact ? (
        <MobileFilterSheet
          title={panelTitle}
          panelId={activePanelId!}
          onClose={closePanel}
          returnFocusTo={returnFocusTo}
        >
          {(initialFocusRef) => renderPanelBody(initialFocusRef)}
        </MobileFilterSheet>
      ) : null}
    </div>
  );
}
