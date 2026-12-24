import "server-only";
import { getPool, type DbQueryable } from "./postgres";
import type { RadarSimilarity } from "@/domain/personalization/personal-radar";

export type RadarInput = { id: string; input: string };

export async function pendingRadarInputs(model: string, limit: number, db: DbQueryable = getPool()) {
  const { rows } = await db.query<RadarInput>(
    `SELECT i.id, i.input_text AS input
     FROM radar_embedding_inputs i
     LEFT JOIN radar_event_embeddings v ON v.event_id = i.id
     WHERE i.is_active AND (v.model IS DISTINCT FROM $1 OR v.input_text IS DISTINCT FROM i.input_text)
     ORDER BY i.id LIMIT $2`, [model, limit],
  );
  return rows;
}

export async function storeRadarVectors(
  model: string, inputs: RadarInput[], vectors: number[][], db: DbQueryable = getPool(),
) {
  // Évite d'écraser une fiche actualisée ou retirée pendant l'appel réseau.
  const result = await db.query(
    `INSERT INTO radar_event_embeddings(event_id, model, input_text, embedding)
     SELECT i.id, $1, i.input_text, b.value::vector
     FROM unnest($2::text[], $3::text[], $4::text[]) AS b(id, input, value)
     JOIN radar_embedding_inputs i ON i.id = b.id AND i.input_text = b.input
     WHERE i.is_active
     ON CONFLICT(event_id) DO UPDATE SET
       model = EXCLUDED.model, input_text = EXCLUDED.input_text, embedding = EXCLUDED.embedding
     RETURNING event_id`,
    [model, inputs.map(r => r.id), inputs.map(r => r.input), vectors.map(v => JSON.stringify(v))],
  );
  return result.rows.length;
}

export async function radarSimilarities(
  userId: string, ids: string[], model: string, db: DbQueryable = getPool(),
) {
  // Les favoris déjà indexés restent utiles après leur sortie du catalogue.
  // Deux copies du même texte ne constituent pas deux signaux.
  const { rows } = await db.query<RadarSimilarity>(
    `WITH liked AS MATERIALIZED (
       SELECT DISTINCT ON (v.input_text) v.embedding
       FROM favorites f
       JOIN radar_event_embeddings v ON v.event_id = f.event_id
       JOIN radar_embedding_inputs i ON i.id = v.event_id AND i.input_text = v.input_text
       WHERE f.user_id = $1 AND v.model = $3
       ORDER BY v.input_text, v.event_id
     )
     SELECT v.event_id AS id, (SELECT count(*)::int FROM liked) AS coverage,
            ARRAY(SELECT 1 - (v.embedding <=> l.embedding) FROM liked l
                  ORDER BY v.embedding <=> l.embedding LIMIT 2) AS nearest
     FROM radar_event_embeddings v
     JOIN radar_embedding_inputs i ON i.id = v.event_id AND i.input_text = v.input_text
     WHERE v.event_id = ANY($2::text[]) AND v.model = $3 AND i.is_active`,
    [userId, ids, model],
  );
  return rows;
}
