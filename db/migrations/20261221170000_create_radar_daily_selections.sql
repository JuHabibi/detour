-- migrate:up

-- Une seule écriture par jour civil. Les IDs survivent au retrait du catalogue.
CREATE TABLE radar_daily_selections (
  captured_at timestamptz NOT NULL,
  selection_day date GENERATED ALWAYS AS
    ((captured_at AT TIME ZONE 'Europe/Paris')::date) STORED PRIMARY KEY,
  event_ids text[] NOT NULL CHECK (
    cardinality(event_ids) > 0 AND array_ndims(event_ids) = 1
    AND array_position(event_ids, NULL) IS NULL
  )
);

-- Première apparition observée, calculée sur tout l'historique avant filtrage.
CREATE VIEW radar_exposures AS
SELECT s.selection_day, s.captured_at, e.event_id, e.position,
       min(s.selection_day) OVER (PARTITION BY e.event_id) AS first_seen_day
FROM radar_daily_selections s
CROSS JOIN LATERAL unnest(s.event_ids) WITH ORDINALITY AS e(event_id, position);

-- migrate:down

DROP VIEW radar_exposures;
DROP TABLE radar_daily_selections;
