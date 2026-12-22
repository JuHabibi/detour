import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EventGrid } from "../components/EventGrid";
import {
  explorerPeriodEmptyMessage,
  explorerPeriodResultTitle,
} from "../explorer-period-copy";

const props = {
  resultTitle: explorerPeriodResultTitle("weekend"),
  emptyMessage: explorerPeriodEmptyMessage("weekend"),
  events: [],
  favorites: new Set<string>(),
  onToggleFavorite: () => {},
};

describe("EventGrid", () => {
  it("affiche un seul titre dynamique, les deux vues et le lieu filtré", () => {
    const html = renderToStaticMarkup(
      <EventGrid {...props} city="Saran" toolbar={<input />} />,
    );
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*><span[^>]*>Ce week-end<\/span>/);
    expect(html.indexOf("<h1")).toBeLessThan(html.indexOf("<input"));
    expect(html).toContain("à Saran");
    expect(html).not.toContain("Orléans");
    expect(html).toContain("Grille");
    expect(html).toContain("Par date");
    expect(html).toContain("0 sortie");
  });

  it("ne double pas le point du mois abrégé dans le titre", () => {
    const resultTitle = explorerPeriodResultTitle("range", {
      from: "2026-12-26", to: "2026-12-27",
    });
    const html = renderToStaticMarkup(<EventGrid {...props} resultTitle={resultTitle} />);
    const heading = html.match(/<h1.*?<\/h1>/)?.[0].replace(/<[^>]+>/g, "");
    expect(heading).toBe("26–27 déc.");
  });

  it("propose d’élargir la période ou d’effacer les critères uniquement pour un résultat vide", () => {
    const actions = { onBroaden: () => {}, onClear: () => {} };
    const html = renderToStaticMarkup(<EventGrid {...props} {...actions} />);
    expect(html).toContain(props.emptyMessage);
    expect(html).toContain("Voir les sorties à venir");
    expect(html).toContain("Effacer les critères");
    for (const state of [{ failed: true }, { pending: true }]) {
      const waiting = renderToStaticMarkup(
        <EventGrid {...props} {...actions} {...state} />,
      );
      expect(waiting).not.toContain(props.emptyMessage);
      expect(waiting).not.toContain("Voir les sorties à venir");
      expect(waiting).not.toContain("0 sortie");
    }
  });

  it("annonce le total et rappelle la progression près du bouton Voir plus", () => {
    const html = renderToStaticMarkup(
      <EventGrid
        {...props}
        events={[
          {
            id: "e1",
            title: "Concert",
            category: "Musique",
            genre: "",
            venue: null,
            city: "Orléans",
            date: "2026-11-01",
            dateLabel: "Dim. 1 nov.",
          },
        ]}
        totalCount={12}
        onShowMore={() => {}}
      />,
    );
    expect(html).toContain("12 sorties");
    expect(html).toContain("1 sur 12");
    expect(html).toContain("Voir plus");
    expect(html).not.toContain(props.emptyMessage);
  });
});
