"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { DetourLogo } from "@/components/layout/DetourLogo";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  HeaderAccountMenu,
  headerAvatarClassName,
  type HeaderAccountUser,
} from "@/components/layout/HeaderAccountMenu";
import { cn } from "@/lib/cn";
import { accountLoginHref } from "@/lib/safe-account-next-path";

/**
 * Échap : restore le focus sur le bouton menu puis ferme.
 * Un clic lien ne passe pas par ici — la navigation garde le focus.
 */
export function closeMobileMenuOnEscape(
  e: Pick<KeyboardEvent, "key"> & { preventDefault: () => void },
  restoreFocus: () => void,
  close: () => void,
): boolean {
  if (e.key !== "Escape") return false;
  e.preventDefault();
  restoreFocus();
  close();
  return true;
}

export type { HeaderAccountUser };

type HeaderProps = {
  favoriteCount: number;
  /** Lien logo — `#top` sur la home, `/` ailleurs. */
  homeHref?: string;
  /**
   * Utilisateur connecté — avatar + menu + nav personnelle.
   * Absent / null = visiteur → avatar silhouette → /account/login, sans cœur ni liens compte.
   */
  user?: HeaderAccountUser | null;
  /**
   * @deprecated Les liens personnels suivent `user` (connecté).
   * Conservé pour compatibilité des call sites.
   */
  showFriseNav?: boolean;
};

function favoritesAriaLabel(count: number): string {
  if (count <= 0) return "Voir mes favoris";
  if (count === 1) return "Voir mon 1 favori";
  return `Voir mes ${count} favoris`;
}

const sections = [
  { href: "/", label: "Radar" },
  { href: "/explorer", label: "Explorer" },
  { href: "/account", label: "Mes carnets", personal: true },
  { href: "/frise", label: "Mon parcours", personal: true },
];

const navLinkClass =
  "transition-colors hover:text-sand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

export function Header({
  favoriteCount,
  homeHref = "#top",
  user = null,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const firstLinkRef = useRef<HTMLAnchorElement>(null);
  const isAuthenticated = Boolean(user);
  const pathname = usePathname();
  const links = sections.filter(({ personal }) => !personal || isAuthenticated);

  // Expose la hauteur réelle du header pour coller les barres sticky (Explorer…).
  useLayoutEffect(() => {
    const el = headerRef.current;
    if (!el) return;

    function syncHeight() {
      const height = headerRef.current?.offsetHeight;
      if (height == null) return;
      document.documentElement.style.setProperty(
        "--detour-header-height",
        `${height}px`,
      );
    }

    syncHeight();
    const observer = new ResizeObserver(syncHeight);
    observer.observe(el);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--detour-header-height");
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;

    firstLinkRef.current?.focus();

    function onKeyDown(e: KeyboardEvent) {
      closeMobileMenuOnEscape(
        e,
        () => menuButtonRef.current?.focus(),
        () => setMenuOpen(false),
      );
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  function closeMenu() {
    setMenuOpen(false);
  }

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-40 bg-paper/95 shadow-[0_1px_0_rgb(30_25_15/13%)] backdrop-blur-sm"
    >
      <div className="detour-shell flex items-center justify-between gap-2 py-3 sm:gap-5 md:gap-3 md:py-4.5 lg:gap-4">
        <Link href={homeHref} className="flex shrink-0">
          <DetourLogo />
        </Link>

        <div className="flex min-w-0 items-center gap-2 sm:gap-3 md:gap-3 lg:gap-5">
          {/* Desktop : Radar · Explorer · (+ carnets / parcours si connecté) */}
          <nav
            aria-label="Sections"
            className="hidden items-center gap-3 text-[11px] font-medium uppercase tracking-[0.12em] text-ink md:flex lg:mr-2.5 lg:gap-7.5 lg:text-[12px] lg:tracking-[0.14em]"
          >
            {links.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                aria-current={pathname === href ? "page" : undefined}
                className={cn(
                  navLinkClass,
                  pathname === href &&
                    "relative after:absolute after:inset-x-0 after:-bottom-1.5 after:h-[3px] after:-rotate-1 after:bg-coral",
                )}
              >
                {label}
              </Link>
            ))}
          </nav>

          {/* Cœur : connecté uniquement — compteur + état filled préservés */}
          {isAuthenticated ? (
            <Link
              href="/account#favoris"
              aria-label={favoritesAriaLabel(favoriteCount)}
              className="relative flex size-9 shrink-0 items-center justify-center text-ink transition-colors hover:text-coral focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:size-10"
            >
              <HeartIcon filled={favoriteCount > 0} />
              <span
                aria-hidden="true"
                className={cn(
                  "absolute -right-0.5 -top-0.5 flex size-3.5 items-center justify-center bg-coral text-[9px] font-semibold text-ink",
                  favoriteCount > 0 ? "opacity-100" : "opacity-0",
                )}
              >
                {favoriteCount > 0 ? favoriteCount : 0}
              </span>
            </Link>
          ) : null}

          {user ? (
            <HeaderAccountMenu user={user} />
          ) : (
            <Link
              href={accountLoginHref("/account")}
              aria-label="Se connecter"
              title="Se connecter"
              className={headerAvatarClassName}
            >
              <GuestProfileSilhouette />
            </Link>
          )}

          <button
            ref={menuButtonRef}
            type="button"
            className="flex size-9 shrink-0 items-center justify-center text-ink transition-colors hover:text-sand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:size-10 md:hidden"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            aria-label={menuOpen ? "Fermer le menu" : "Ouvrir le menu"}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <MenuIcon open={menuOpen} />
          </button>
        </div>
      </div>

      {menuOpen ? (
        <nav
          id={menuId}
          aria-label="Sections"
          className="border-t border-line md:hidden"
        >
          <ul className="detour-shell flex flex-col gap-1 py-3 text-[13px] font-medium uppercase tracking-[0.14em] text-ink">
            {links.map(({ href, label }, index) => (
              <li key={href}>
                <Link
                  ref={index === 0 ? firstLinkRef : undefined}
                  href={href}
                  aria-current={pathname === href ? "page" : undefined}
                  className={cn(
                    "block py-2.5",
                    navLinkClass,
                    pathname === href &&
                      "underline decoration-coral decoration-2 underline-offset-4",
                  )}
                  onClick={closeMenu}
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </header>
  );
}

/** Silhouette profil blanche — même cercle que l’avatar connecté. */
function GuestProfileSilhouette() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className="sm:h-[18px] sm:w-[18px]"
    >
      <circle cx="12" cy="8" r="3.75" />
      <path d="M5.5 19.25c0-3.45 2.9-5.75 6.5-5.75s6.5 2.3 6.5 5.75c0 .55-.45 1-1 1H6.5c-.55 0-1-.45-1-1Z" />
    </svg>
  );
}

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {open ? (
        <path
          d="M6 6l12 12M18 6L6 18"
          className="stroke-current"
          strokeWidth="1.7"
          strokeLinecap="square"
        />
      ) : (
        <path
          d="M4 7h16M4 12h16M4 17h16"
          className="stroke-current"
          strokeWidth="1.7"
          strokeLinecap="square"
        />
      )}
    </svg>
  );
}

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 20s-7.2-4.4-9.2-8.6C1.2 8.2 3 5 6.4 5c2 0 3.3 1.1 3.6 1.5C10.3 6.1 11.6 5 13.6 5 17 5 18.8 8.2 17.2 11.4 15.2 15.6 12 20 12 20Z"
        className={cn(filled ? "fill-coral stroke-coral" : "stroke-current")}
        strokeWidth="1.6"
      />
    </svg>
  );
}
