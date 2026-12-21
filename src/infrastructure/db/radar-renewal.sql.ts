// La vue calcule first_seen_day avant la restriction aux 31 jours utiles.
// Un événement retiré du catalogue reste visible via son identifiant.
export const RADAR_RENEWAL_SQL = `
WITH latest AS (
  SELECT max(selection_day) AS day FROM radar_daily_selections
  WHERE selection_day <= $1::date
)
SELECT to_char(r.selection_day, 'YYYY-MM-DD') AS day,
       r.event_id AS "eventId", e.title, r.position::int AS position,
       to_char(r.first_seen_day, 'YYYY-MM-DD') AS "firstSeenDay"
FROM radar_exposures r
CROSS JOIN latest
LEFT JOIN events e ON e.id = r.event_id
WHERE r.selection_day BETWEEN latest.day - $2::int AND latest.day
`;
