-- migrate:up
CREATE EXTENSION IF NOT EXISTS vector;

-- Une représentation partagée par fiche. Aucune référence à un compte.
CREATE TABLE radar_event_embeddings (
  event_id text PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  model text NOT NULL,
  input_text text NOT NULL,
  embedding vector(512) NOT NULL CHECK (vector_norm(embedding) > 0)
);

-- Même contenu pour l'indexation et pour la lecture. Un texte modifié
-- invalide immédiatement le vecteur, un simple décalage de séance le préserve.
CREATE VIEW radar_embedding_inputs AS
SELECT id, is_active,
       concat_ws(E'\n', left(btrim(title), 220),
                 left(nullif(btrim(genre), ''), 100),
                 left(nullif(btrim(description), ''), 1200)) AS input_text
FROM events
WHERE length(btrim(description)) >= 80 OR length(btrim(genre)) >= 3;

-- migrate:down
DROP VIEW radar_embedding_inputs;
DROP TABLE radar_event_embeddings;
-- L'extension peut être partagée avec d'autres tables.
