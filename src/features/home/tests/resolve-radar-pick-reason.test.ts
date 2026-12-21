import { describe, expect, it } from "vitest";
import type { EventItem } from "@/data/types";
import { resolveRadarPickReason } from "@/features/home/resolve-radar-pick-reason";

function radarItem(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: "evt-1",
    title: "Concert local",
    category: "Musique",
    genre: "Concert",
    venue: "Salle municipale",
    city: "Orléans",
    date: "2026-11-12",
    dateLabel: "Jeudi 12 novembre",
    startAt: "2026-11-12T20:00:00+02:00",
    ...overrides,
  };
}

describe("resolveRadarPickReason", () => {
  it("publie une reason IA concrète et étayée par la fiche", () => {
    const reason = resolveRadarPickReason(
      radarItem({
        title: "Duo Zéphyr",
        description:
          "Concerts enregistrés pour la réalisation d’un CD live à la MJC.",
        radarAiReasons: [
          "Concerts enregistrés pour la réalisation d’un CD live.",
        ],
        radarSelectionReasons: ["high-appeal", "local-discovery"],
      }),
    );
    expect(reason).toBe(
      "Concerts enregistrés pour la réalisation d’un CD live.",
    );
  });

  it("publie une singularité de format étayée (théâtre de papier)", () => {
    expect(
      resolveRadarPickReason(
        radarItem({
          title: "Saison culturelle : La Fabrique",
          city: "Saint-Jean-de-Braye",
          description:
            "« La Fabrique », de la compagnie Sans soucis. Ce théâtre de papier et musique est à découvrir.",
          radarAiReasons: [
            "Théâtre de papier et musique présenté par la compagnie Sans soucis.",
          ],
        }),
      ),
    ).toBe(
      "Théâtre de papier et musique présenté par la compagnie Sans soucis.",
    );
  });

  it("rejette une reason IA non étayée par la fiche", () => {
    expect(
      resolveRadarPickReason(
        radarItem({
          title: "Concert de saison",
          description: "Un concert de la saison culturelle.",
          radarAiReasons: [
            "Performance qui transforme un loto en proposition chorégraphique.",
          ],
        }),
      ),
    ).toBeNull();
  });

  it("rejette ville / commune seule (justification pauvre)", () => {
    expect(
      resolveRadarPickReason(
        radarItem({
          city: "Saint-Jean-de-Braye",
          description: "Spectacle de la compagnie Sans soucis.",
          radarSelectionReasons: ["local-discovery", "high-appeal"],
          radarAiReasons: ["Programmé à Saint-Jean-de-Braye."],
        }),
      ),
    ).toBeNull();
  });

  it("rejette billetterie / inscription seule", () => {
    expect(
      resolveRadarPickReason(
        radarItem({
          registrationUrl: "https://book.example/event",
          radarSelectionReasons: ["booking-available"],
          radarAiReasons: ["Billetterie ou inscription disponible en ligne."],
        }),
      ),
    ).toBeNull();
  });

  it.each([
    "Tarif dégressif à partir de 3 ateliers.",
    "Tarif réduit pour les ateliers d’écriture.",
    "Prix de 70 euros pour le cycle d'ateliers.",
    "Le cycle d'ateliers coûte 70 €.",
    "Une remise de 20% pour les ateliers d’écriture.",
  ])("rejette une justification purement tarifaire : %s", (pricing) => {
    expect(
      resolveRadarPickReason(
        radarItem({
          title: "Une ville de mots",
          description: "Cycle d'écriture hebdomadaire sur six semaines.",
          conditions: "70 euros le cycle, tarif dégressif à partir de 3 ateliers.",
          radarAiReasons: [pricing],
        }),
      ),
    ).toBeNull();
  });

  it("privilégie une justification culturelle après une raison tarifaire", () => {
    expect(
      resolveRadarPickReason(
        radarItem({
          title: "Une ville de mots",
          description: "Atelier d'écriture sur le thème de la ville et de ses récits.",
          conditions: "Tarif dégressif à partir de 3 ateliers.",
          radarAiReasons: [
            "Tarif dégressif à partir de 3 ateliers.",
            "Atelier d'écriture sur le thème de la ville et de ses récits.",
          ],
        }),
      ),
    ).toBe("Atelier d'écriture sur le thème de la ville et de ses récits.");
  });

  it.each([
    "Un concert 100% acoustique mêlant guitare, voix et improvisation.",
    "Un spectacle documentaire sur le coût de la vie et le travail.",
    "Prix du public pour ce documentaire sur la création musicale.",
    "Grand prix du jury pour ce film documentaire sur la danse.",
    "Un atelier qui aborde l’écriture comme une déambulation autour de la ville, proposé par Bertrand Runtz.",
  ])("préserve un angle culturel documenté : %s", (reason) => {
    expect(resolveRadarPickReason(radarItem({
      description: reason,
      radarAiReasons: [reason],
    }))).toBe(reason);
  });

  it("ne prend pas les conditions pratiques pour une preuve de contenu culturel", () => {
    expect(resolveRadarPickReason(radarItem({
      title: "Une ville de mots",
      description: "Cycle hebdomadaire sur six semaines.",
      conditions: "Ateliers et adhésion annuelle pour participer au cycle.",
      radarAiReasons: ["Ateliers hebdomadaires pour participer au cycle."],
    }))).toBeNull();
  });

  it("rejette gratuité seule", () => {
    expect(
      resolveRadarPickReason(
        radarItem({
          conditions: "Gratuit",
          radarAiReasons: ["Entrée gratuite."],
          radarSelectionReasons: ["singular"],
        }),
      ),
    ).toBeNull();
  });

  it("ne crée pas de fallback générique sans raison IA", () => {
    expect(
      resolveRadarPickReason(
        radarItem({
          id: "openagenda:unknown",
          city: "La Chapelle-Saint-Mesmin",
          venue: "Médiathèque",
          conditions: "Gratuit, sur inscription",
          registrationUrl: "https://example.com/resa",
          editorialBadge: "À réserver",
          radarSelectionReasons: [
            "local-discovery",
            "booking-available",
            "headline-appeal",
          ],
          radarSlot: "worth-planning",
          radarAiReasons: undefined,
        }),
      ),
    ).toBeNull();
  });

  it("écarte la billetterie même quand la phrase figure mot pour mot dans la description", () => {
    const reason = "La billetterie ouvre le 3 septembre à midi.";
    expect(resolveRadarPickReason(radarItem({
      description: reason, radarAiReasons: [reason],
    }))).toBeNull();
  });

  it("ne génère pas de texte à partir de l’identifiant", () => {
    expect(resolveRadarPickReason(radarItem({ id: "openagenda:36101666" }))).toBeNull();
  });

  it("choisit le détail documenté au-delà du titre, pour une discipline inédite", () => {
    const title = "Balade sur les traces des animaux";
    const detail = "Les visiteurs moulent les empreintes découvertes dans la boue.";
    const item = radarItem({ title, description: title + ". " + detail });
    for (const reasons of [[title, detail], [detail, title]]) {
      expect(resolveRadarPickReason({ ...item, radarAiReasons: reasons })).toBe(detail);
    }
  });

  it("écarte une première liée à une séance et conserve un fait durable", () => {
    const detail = "Les participants fabriquent leur propre lanterne.";
    const premiere = "Première du spectacle après une résidence locale.";
    expect(resolveRadarPickReason(radarItem({
      description: premiere + " " + detail, radarAiReasons: [premiere, detail],
    }))).toBe(detail);
  });

  it("affiche une phrase entière ou masque un extrait trop long ou déjà coupé", () => {
    const full = "Les participants fabriquent leur propre lanterne.";
    const long = full.repeat(5);
    for (const incomplete of [long, full.slice(0, -1) + "…"]) {
      const item = radarItem({ description: long, radarAiReasons: [incomplete] });
      expect(resolveRadarPickReason(item)).toBeNull();
      expect(resolveRadarPickReason({ ...item, radarAiReasons: [incomplete, full] })).toBe(full);
    }
  });

  it("ignore relevanceReason machine", () => {
    expect(
      resolveRadarPickReason(
        radarItem({
          relevanceReason: "strong-category:spectacle",
          radarSelectionReasons: ["high-appeal"],
        }),
      ),
    ).toBeNull();
  });

  it("rejette une reason IA d’urgence inventée", () => {
    expect(
      resolveRadarPickReason(
        radarItem({
          description: "Concert enregistré pour un CD live.",
          radarAiReasons: ["Dernière chance, bientôt complet."],
        }),
      ),
    ).toBeNull();
  });

  it("n’invente pas d’urgence à partir d’une date proche", () => {
    expect(
      resolveRadarPickReason(
        radarItem({
          startAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
          dateLabel: "Demain",
          radarSelectionReasons: ["singular"],
        }),
      ),
    ).toBeNull();
  });
});
