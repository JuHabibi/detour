import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { DetourEvent } from "@/domain/events/event";
import { enrichMapadoAvailability } from "@/application/availability/enrich-mapado-availability";
import { createDetourSyncSources } from "@/infrastructure/create-detour-sync-sources";
import { MAPADO_CHECY_TENANT as tenant } from "./mapado-config";
import { parseMapadoPortalCatalog } from "./mapado-portal-catalog";
import { createMapadoPortalLoader } from "./mapado-portal-loader";
import { reconcileMapadoSchedules } from "./mapado-schedule";

const html = readFileSync(new URL("./fixtures/portal-checy-mpd-card.html", import.meta.url), "utf8");
const slot = {
  startAt: "2027-05-14T18:30:00.000Z",
  endAt: "2027-05-14T20:30:00.000Z",
  allDay: false,
};
const event: DetourEvent = {
  id: "openagenda:test",
  title: "Roméo & Juliette - Saison culturelle 26/27",
  ...slot,
  occurrences: [slot],
  city: "Chécy",
  venue: "Espace George Sand",
  registrationUrl: "https://www.checy.fr/billetterie/",
  category: null, genre: null, description: null, imageUrl: null, latitude: null,
  longitude: null, conditions: null, source: null, sourceUrl: null,
};
const label = "Jeu. 13 mai 2027 à 20:30";
const path = "/event/778816-romeo-et-juliette";
const booking = new URL(path, tenant.portalUrl).href;
function reconcile(events = [event], page = html) {
  return reconcileMapadoSchedules(events, tenant, parseMapadoPortalCatalog(page, tenant.portalUrl));
}

describe("contrôle des séances Mapado", () => {
  it("rectifie la séance unique, sa durée et son lien sans modifier la source ni retraiter la même date", () => {
    const { events, checks } = reconcile();
    const corrected = { ...slot, startAt: "2027-05-13T18:30:00.000Z", endAt: "2027-05-13T20:30:00.000Z" };
    expect(events).toEqual([{ ...event, ...corrected, occurrences: [corrected], registrationUrl: booking }]);
    expect(checks).toEqual([{ eventId: event.id, sourceStart: slot.startAt, ticketingStart: corrected.startAt, reason: "corrected" }]);
    expect(reconcile(events).checks).toEqual([]);
    expect(event.occurrences).toEqual([slot]);
  });

  it("tolère le suffixe de ville et les apostrophes, quel que soit l'identifiant", () => {
    const page = html.replace("ROMÉO ET JULIETTE", "LE JOURNAL D&#x27;EDOUARD BAER À CHÉCY")
      .replace(label, "Jeu. 27 mai 2027 à 20:30");
    const dates = { ...slot, startAt: "2027-05-28T20:30:00+02:00", endAt: "2027-05-28T22:30:00+02:00" };
    const source = { ...event, ...dates, occurrences: [dates], id: "other", title: "Le journal d’Édouard Baer - Saison culturelle 26/27" };
    expect(reconcile([source], page).events[0].startAt).toBe("2027-05-27T18:30:00.000Z");
  });

  it("accepte un nouvel horaire si la source lie directement la même fiche", () => {
    const page = html.replace(label, "Ven. 14 mai 2027 à 19:00");
    expect(reconcile([event], page).events[0]).toBe(event);
    const direct = { ...event, registrationUrl: booking };
    expect(reconcile([direct], page).events[0].startAt).toBe("2027-05-14T17:00:00.000Z");
  });

  it("compare les heures civiles au passage en heure d'été", () => {
    const dates = { ...slot, startAt: "2027-03-27T19:30:00Z", endAt: "2027-03-27T21:30:00Z" };
    const source = { ...event, ...dates, occurrences: [dates] };
    const page = html.replace(label, "Dim. 28 mars 2027 à 20:30");
    expect(reconcile([source], page).events[0].startAt).toBe("2027-03-28T18:30:00.000Z");
  });

  it.each([
    { city: "Orléans" }, { venue: "Autre salle" }, { title: "Roméo" },
    { registrationUrl: "https://autre.fr/checy.fr/billetterie" },
    { registrationUrl: tenant.portalUrl + "event/123-autre" },
    { registrationUrl: null }, { endAt: null }, { allDay: true },
    { occurrences: [] }, { occurrences: undefined },
    { occurrences: [slot, { ...slot, endAt: "2027-05-14T21:30:00Z" }] },
    { occurrences: [{ ...slot, startAt: "2027-05-14T17:30:00Z" }] },
  ])("conserve l'original si la preuve est insuffisante (%j)", (values) => {
    const source = { ...event, ...values };
    expect(reconcile([source]).events[0]).toBe(source);
  });

  it.each([
    "Jeu. 13 mai 2027", "Jeu. 13 mai 2027 à 20:30 et à 22:30",
    "Jeu. 13 mai 2027 à 20:30</span><span>et à 22:30",
    "Ven. 13 mai 2027 à 20:30", "Jeu. 6 mai 2027 à 20:30",
    "Jeu. 13 mai 2027 à 20:00", "Jeu. 32 mai 2027 à 20:30",
  ])("ne déduit aucune séance de %s", (value) => {
    expect(reconcile([event], html.replace(label, value)).events[0]).toBe(event);
  });

  it("signale les doublons des deux côtés et les cartes multi-dates du même spectacle", () => {
    const duplicates = reconcile([event, { ...event, id: "second" }]);
    expect(duplicates.checks.map((item) => item.reason)).toEqual(["ambiguous", "ambiguous"]);
    const second = html.replace(label, "Mer. 12 mai 2027 à 20:30");
    expect(reconcile([event], html + second).events[0]).toBe(event);
    expect(reconcile([event], html + second.replace(path, "/event/999-autre")).checks[0].reason).toBe("ambiguous");
  });

  it("écarte une ville différente sur la carte et un titre trop générique sans lien direct", () => {
    expect(reconcile([event], html.replaceAll("CHÉCY", "AUTRE")).events[0]).toBe(event);
    const generic = { ...event, title: "Concert" };
    expect(reconcile([generic], html.replace("ROMÉO ET JULIETTE", "CONCERT")).events[0]).toBe(generic);
  });

  it.each(["Dim. 28 mars 2027 à 02:30", "Dim. 31 oct. 2027 à 02:30"])(
    "écarte même une heure directe si elle est ambiguë ou inexistante (%s)", (time) => {
      const source = { ...event, registrationUrl: booking };
      expect(reconcile([source], html.replace(label, time)).events[0]).toBe(source);
    },
  );

  it("ne lit pas le portail sans candidat et ne relance pas un portail indisponible", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 503 }));
    const loadPortal = createMapadoPortalLoader({ fetchImpl });
    const [orleans] = createDetourSyncSources(loadPortal);
    await orleans.checkSchedules!([{ ...event, city: "Tours", registrationUrl: null }]);
    expect(fetchImpl).not.toHaveBeenCalled();
    await expect(orleans.checkSchedules!([event])).rejects.toThrow("portal_http_503");
    const result = await enrichMapadoAvailability({
      tenant, events: [event], loadPortal, fetchImpl, dryRun: true, knownProviderEventUrls: new Map(),
    });
    expect(result.errors).toEqual(["portal_http_503"]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("réutilise le catalogue pour les disponibilités et le recharge au prochain cron", async () => {
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) =>
      new Response(String(url) === tenant.portalUrl ? html : '<script>{"availabilityStatus":"onSale","ticketingCategory":"test"}</script>'));
    const loadPortal = createMapadoPortalLoader({ fetchImpl });
    const [orleans] = createDetourSyncSources(loadPortal);
    const { events } = await orleans.checkSchedules!([event]);
    const result = await enrichMapadoAvailability({
      tenant, events, loadPortal, fetchImpl, dryRun: true, knownProviderEventUrls: new Map(),
    });
    expect(result.availableCount).toBe(1);
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([tenant.portalUrl, booking]);
    await createMapadoPortalLoader({ fetchImpl })(tenant);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
});
