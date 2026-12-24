import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { rankRadarMatches } from "@/domain/personalization/personal-radar";
import type { DbQueryable } from "./postgres";
import { pendingRadarInputs, radarSimilarities, storeRadarVectors } from "./radar-embeddings.repository";

function migration(name: string) {
  return readFileSync(new URL("../../../db/migrations/" + name + ".sql", import.meta.url), "utf8")
    .split("-- migrate:down");
}

const [up, down] = migration("20261224090000_create_radar_embeddings");
const vec = (x: number, y: number) => [x, y, ...Array(510).fill(0)];

describe("Affinités du Radar sur PostgreSQL avec pgvector", () => {
  const db = new PGlite({ extensions: { vector } });
  const client = db as unknown as DbQueryable;
  beforeAll(async () => {
    await db.exec(migration("20260906120000_create_events_and_source_syncs")[0]);
    await db.exec("CREATE TABLE favorites(user_id text, event_id text)");
    await db.exec(up);
  }, 20000);
  afterAll(async () => {
    await db.exec(down);
    await db.close();
  });
  beforeEach(async () => {
    await db.exec(`TRUNCATE events, favorites CASCADE;
      INSERT INTO events(id, adapter_id, title, genre, start_at, last_seen_at)
      SELECT id, 'test', name, 'Concert', now(), now()
      FROM (VALUES ('a','Beat Torrent'), ('b','Thundercat'), ('c','FKJ'), ('copy','FKJ'),
        ('d','Hommage à Michel Delpech'), ('e','Découverte funk'), ('f','Concert du jour')) t(id,name);
      INSERT INTO favorites VALUES ('julien','a'), ('julien','b'), ('julien','c'),
        ('julien','copy'), ('other','d')`);
  });

  it("compare les deux voisins du compte et exclut une affinité faible de même catégorie", async () => {
    const inputs = await pendingRadarInputs("v1", 20, client);
    // Vecteurs synthétiques. Le calcul cosinus, le filtrage SQL et la décision sont réels.
    const vectors = [vec(1, 0), vec(0.9, 0.1), vec(0.8, 0.2), vec(0.8, 0.2),
      vec(0, 1), vec(1, 0.1), vec(0.4, 0.8)];
    expect(await storeRadarVectors("v1", inputs, vectors, client)).toBe(7);
    const candidates = ["d", "e", "f"];
    const rows = await radarSimilarities("julien", candidates, "v1", client);
    expect(rows.map(r => r.coverage)).toEqual([3, 3, 3]);
    expect(rankRadarMatches(rows, ["f"])).toEqual([{ id: "e", replaces: "f" }]);
    expect(rankRadarMatches(await radarSimilarities("other", candidates, "v1", client), ["f"])).toEqual([]);
    expect(await radarSimilarities("julien", candidates, "v2", client)).toEqual([]);
  });

  it("réindexe un changement de texte, jamais un changement de séance", async () => {
    await db.exec("UPDATE events SET genre = null, description = 'Entrée libre' WHERE id = 'a'");
    const inputs = await pendingRadarInputs("v1", 10, client);
    expect(inputs).toHaveLength(6);
    await db.exec("UPDATE events SET title = 'Nouveau titre' WHERE id = 'd'");
    expect(await storeRadarVectors("v1", inputs, inputs.map(() => vec(1, 1)), client)).toBe(5);
    await db.exec("UPDATE events SET start_at = now(); UPDATE events SET genre = 'Rock' WHERE id = 'e'");
    expect((await pendingRadarInputs("v1", 10, client)).map(r => r.id)).toEqual(["d", "e"]);
    expect(await radarSimilarities("julien", ["d", "e"], "v1", client)).toEqual([]);
    expect(await pendingRadarInputs("v2", 10, client)).toHaveLength(6);
  });
});
