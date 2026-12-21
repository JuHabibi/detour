import type { EventItem } from "@/data/types";
// Les mêmes textes servent à la carte principale et à la fiche.
const MAX_REASON_LENGTH = 180;

/**
 * Affirmations d’urgence / rareté commerciale interdites sans preuve source.
 * Une simple proximité de date ne doit jamais produire ces formulations.
 */
const FORBIDDEN_URGENCY =
  /places limitées|derni[eè]re chance|r[eé]servation obligatoire|unique repr[eé]sentation|bient[oô]t complet|presque complet|derni[eè]res places|vite complet|urgence/i;

/** Codes machine / labels trop génériques — jamais publiés tels quels. */
const MACHINE_OR_GENERIC_REASON =
  /^(singular|local-discovery|local discovery|high-appeal|headline-appeal|booking-available|billetterie|booking|reservation|ok|test)$/i;

/**
 * Les modalités tarifaires restent dans les informations pratiques. Ne pas
 * confondre prix artistique / pourcentage descriptif avec un prix d'entrée.
 */
const PRICING_ONLY_REASON =
  /^(?:(?:le|les|un|une)\s+)?(?:tarifs?|co[uû]t|paiement|adh[eé]sion|abonnement|forfait)\b|\b(?:tarifs?|prix)\s+(?:d[eé]gressifs?|r[eé]duits?|libres?)\b|\bprix\s+(?:de\s+)?\d|\b\d+(?:[.,]\d+)?\s*(?:€|euros?\b)|\b(?:r[eé]duction|remise)\s+(?:de\s+)?\d|\b\d+\s*%\s*(?:de\s+)?(?:r[eé]duction|remise)/i;

/** Informations logistiques déjà exposées dans la fiche. */
const SHALLOW_PRACTICAL_REASON =
  /^(programm[eé]e?\s+[àa]\s+\w|dans (un |une )?(lieu|salle|commune|ville)|(?:(?:la|une)\s+)?billetterie|(?:ouverture|horaires?) de (?:la )?billetterie|inscription disponible|r[eé]servation disponible|entr[eé]e gratuite|sur inscription|gratuit(\.?)$)/i;

const STOPWORDS = new Set([
  "a",
  "au",
  "aux",
  "avec",
  "ce",
  "cet",
  "cette",
  "dans",
  "de",
  "des",
  "du",
  "en",
  "et",
  "la",
  "le",
  "les",
  "ou",
  "pour",
  "par",
  "un",
  "une",
  "sur",
  "qui",
  "que",
  "d",
  "l",
  "est",
  "sont",
  "plus",
  "apres",
  "après",
  "entre",
  "vers",
  "chez",
  "se",
  "sa",
  "son",
  "ses",
]);

// Un assessment décrit l’événement entier et peut être réutilisé après un
// changement de séance. Il ne prouve pas qu’une séance est la première.
const SESSION_CLAIM =
  /\b(?:en avant-premiere|(?:avant-)?premiere (?:du spectacle|de la piece|de la creation|locale|mondiale|nationale|representation|seance|projection)|derniere (?:representation|seance|projection))\b/;

function meaningfulWords(value: string): Set<string> {
  return new Set(tokenize(value).filter(word => word.length >= 4 && !STOPWORDS.has(word)));
}

/** Départage les raisons par les détails étayés absents du titre et des badges. */
export function resolveRadarPickReason(event: EventItem): string | null {
  if (!event.radarAiReasons?.length || !event.description) return null;

  const description = meaningfulWords(event.description);
  const metadata = meaningfulWords([event.title, event.genre, event.category, event.sourceCategory].join(" "));
  let best: string | null = null;
  let bestScore = 0;

  for (const raw of event.radarAiReasons) {
    const reason = sanitizeReasonText(raw);
    if (!reason || reason.length < 24 || reason.length > MAX_REASON_LENGTH) continue;
    if (/(?:…|\.\.\.)[»”"]?$/.test(reason)) continue;
    if (MACHINE_OR_GENERIC_REASON.test(reason) || FORBIDDEN_URGENCY.test(reason)
      || SHALLOW_PRACTICAL_REASON.test(reason) || PRICING_ONLY_REASON.test(reason)
      || SESSION_CLAIM.test(normalize(reason))) continue;

    const words = meaningfulWords(reason);
    const supported = [...words].filter(word => description.has(word) || metadata.has(word));
    const details = supported.filter(word => description.has(word) && !metadata.has(word));
    if (details.length < 2 || supported.length < words.size * 0.4) continue;

    // Détails distincts par rapport à la longueur ; l’ordre du fournisseur
    // départage les égalités. Une liste de mots plus longue ne suffit pas.
    const score = details.length / Math.sqrt(words.size);
    if (score > bestScore) {
      best = reason;
      bestScore = score;
    }
  }
  return best;
}

function tokenize(value: string): string[] {
  return normalize(value)
    .split(/[^a-z0-9àâäéèêëïîôùûüçœ]+/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

function sanitizeReasonText(value: string): string | null {
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed) return null;
  // Évite de republier une clé machine type « cultural-keyword:… ».
  if (/^[a-z0-9_-]+:[a-z0-9_-]+$/i.test(trimmed)) return null;
  return trimmed;
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
