import type { DetourEvent } from "@/domain/events/event";

/**
 * Rectifications vérifiées auprès de la billetterie, limitées au créneau
 * contradictoire. Retirer l'entrée dès que le flux est corrigé.
 */
const corrections = new Map([
  [
    "openagenda:5936382",
    {
      // Chécy, vérifié le 22/12/2026. La billetterie et l'affiche concordent.
      booking: "https://billetterie-checy.mapado.com/event/780174-le-journal-dedouard-baer-a-checy",
      sourceStart: "2027-05-28T20:30:00+02:00",
      sourceEnd: "2027-05-28T22:30:00+02:00",
      confirmedStart: "2027-05-27T20:30:00+02:00",
    },
  ],
]);

export function applyVerifiedSchedule(event: DetourEvent): DetourEvent {
  const correction = corrections.get(event.id);
  if (!correction) return event;

  const start = Date.parse(correction.sourceStart);
  const end = Date.parse(correction.sourceEnd);
  const matches = (slot: Pick<DetourEvent, "startAt" | "endAt" | "allDay">) =>
    !slot.allDay && Date.parse(slot.startAt) === start &&
    slot.endAt !== null && Date.parse(slot.endAt) === end;

  // Une annulation, une nouvelle représentation ou un horaire modifié
  // rendent la vérification caduque. Ne jamais recréer une séance supprimée.
  if (!matches(event)) return event;
  const slots = event.occurrences;
  if (slots && (slots.length !== 1 || !matches(slots[0]))) return event;

  const confirmed = Date.parse(correction.confirmedStart);
  const dates = {
    startAt: new Date(confirmed).toISOString(),
    endAt: new Date(confirmed + (end - start)).toISOString(),
  };
  return {
    ...event,
    ...dates,
    occurrences: slots?.map((slot) => ({ ...slot, ...dates })),
    registrationUrl: correction.booking,
  };
}
