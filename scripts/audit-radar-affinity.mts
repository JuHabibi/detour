/**
 * Diagnostic opt-in. Une requête embeddings facturable sur des fiches fictives.
 * Base éphémère, aucun accès aux comptes ni à la base de Détour.
 */
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { rankRadarMatches } from "../src/domain/personalization/personal-radar";
import { embedRadarTexts, RADAR_MODEL } from "../src/infrastructure/ai/radar-embeddings";
import type { DbQueryable } from "../src/infrastructure/db/postgres";
import {
  pendingRadarInputs, radarSimilarities, storeRadarVectors,
} from "../src/infrastructure/db/radar-embeddings.repository";

const fixtures = [
  ["a", "Beat Torrent", "Deux platinistes découpent des samples et enchaînent scratch, hip-hop et rythmiques électroniques."],
  ["b", "Thundercat", "Entre basse électrique virtuose, harmonies de jazz et chant soul, le trio improvise autour de grooves funk."],
  ["c", "FKJ", "Claviers, guitare et saxophone se superposent en direct dans un set mêlant soul, jazz et beats électroniques."],
  ["d", "Hommage à Michel Delpech", "Un récital de chanson française revisite les grands succès populaires des années soixante-dix avec piano et cordes."],
  ["e", "Découverte instrumentale", "Un bassiste et un producteur croisent funk, accords de jazz et hip-hop instrumental sur des boucles électroniques."],
  ["f", "Soirée de musique de chambre", "Le quatuor à cordes interprète deux œuvres du répertoire classique viennois lors de ce concert acoustique."],
];

const db = new PGlite({ extensions: { vector } });
const client = db as unknown as DbQueryable;
try {
  await db.exec(`CREATE TABLE events(id text PRIMARY KEY, title text, description text, genre text, is_active boolean DEFAULT true);
    CREATE TABLE favorites(user_id text, event_id text);
    INSERT INTO favorites VALUES ('demo','a'), ('demo','b'), ('demo','c')`);
  const sql = readFileSync(new URL("../db/migrations/20261224090000_create_radar_embeddings.sql", import.meta.url), "utf8");
  await db.exec(sql.split("-- migrate:down")[0]);
  for (const row of fixtures) {
    await db.query("INSERT INTO events(id,title,description) VALUES ($1,$2,$3)", row);
  }
  const inputs = await pendingRadarInputs(RADAR_MODEL, fixtures.length, client);
  if (inputs.length !== fixtures.length) throw new Error("Une fiche est inéligible.");
  const vectors = await embedRadarTexts(inputs.map(row => row.input));
  await storeRadarVectors(RADAR_MODEL, inputs, vectors, client);
  const rows = await radarSimilarities("demo", ["d", "e", "f"], RADAR_MODEL, client);
  const matches = rankRadarMatches(rows, ["f"]);
  console.table(rows.map(({ id, nearest }) => ({
    concert: fixtures.find(row => row[0] === id)?.[1],
    voisin1: nearest[0].toFixed(3),
    voisin2: nearest[1].toFixed(3),
    décision: id === "f" ? "référence publique" : matches.some(m => m.id === id) ? "éligible" : "écarté",
  })));
  if (matches.some(m => m.id === "d") || !matches.some(m => m.id === "e")) {
    console.warn("Résultat à examiner avant activation. Vérifier les textes et les seuils sur davantage de cas.");
    process.exitCode = 1;
  }
} finally {
  await db.close();
}
