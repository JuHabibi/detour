import { DetourLogo } from "@/components/layout/DetourLogo";
import Link from "next/link";
import {
  CONFIDENTIALITE_PATH,
  MENTIONS_LEGALES_PATH,
} from "@/config/legal";
import { publicWeekendPath } from "@/config/public-weekend-path";

const footerLinkClass =
  "text-sm text-sand transition-colors hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/**
 * Footer éditorial des pages publiques.
 * Liens uniquement vers des routes réelles — pas de CGU / contact inventés.
 */
export function SiteFooter() {
  const weekendHref = publicWeekendPath();

  return (
    <footer className="border-t border-line py-12 md:py-14">
      <div className="detour-shell grid gap-10 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] md:gap-12">
        <div className="max-w-md space-y-3">
          <DetourLogo />
          <p className="text-sm leading-6 text-sand">
            Radar culturel local autour d’Orléans, pour repérer ce qui mérite
            votre attention, pas pour tout lister.
          </p>
        </div>

        <nav aria-label="Pied de page" className="md:justify-self-end">
          <p className="font-editorial text-lg text-ink">Découvrir</p>
          <ul className="mt-3 space-y-2">
            <li>
              <Link href="/" className={footerLinkClass}>
                Le Radar
              </Link>
            </li>
            <li>
              <Link href="/explorer" className={footerLinkClass}>
                Explorer les sorties
              </Link>
            </li>
            <li>
              <Link href={weekendHref} className={footerLinkClass}>
                Ce week-end à Orléans
              </Link>
            </li>
          </ul>
        </nav>

        <nav aria-label="Informations légales" className="md:justify-self-end">
          <p className="font-editorial text-lg text-ink">Informations</p>
          <ul className="mt-3 space-y-2">
            <li>
              <Link href={MENTIONS_LEGALES_PATH} className={footerLinkClass}>
                Mentions légales
              </Link>
            </li>
            <li>
              <Link href={CONFIDENTIALITE_PATH} className={footerLinkClass}>
                Confidentialité
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
