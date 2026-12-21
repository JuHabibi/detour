import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { parseArgs } from "node:util";
import pg from "pg";
import {
  buildRadarRenewalAudit,
  formatRadarRenewalAudit,
  RADAR_WINDOWS,
  type RadarExposure,
} from "../src/application/debug/radar-renewal";
import { isParisDateKey, toParisDateKey } from "../src/domain/time/when-filter";
import { RADAR_RENEWAL_SQL } from "../src/infrastructure/db/radar-renewal.sql";

async function main() {
  const { values } = parseArgs({
    options: { json: { type: "boolean" }, "as-of": { type: "string" } },
  });
  const asOf = values["as-of"] ?? toParisDateKey(new Date());
  if (!isParisDateKey(asOf)) {
    console.error("Date invalide. Utiliser --as-of YYYY-MM-DD.");
    process.exitCode = 1;
    return;
  }
  if (existsSync(".env.local")) loadEnvFile(".env.local");
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    console.error("DATABASE_URL absente. Vérifier .env.local ou l’environnement.");
    process.exitCode = 1;
    return;
  }

  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000 });
  try {
    await client.connect();
    const { rows } = await client.query<RadarExposure>(RADAR_RENEWAL_SQL, [
      asOf,
      Math.max(...RADAR_WINDOWS),
    ]);
    const report = buildRadarRenewalAudit(rows, asOf);
    console.log(
      values.json ? JSON.stringify(report, null, 2) : formatRadarRenewalAudit(report),
    );
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  // Ne jamais afficher une URL de connexion, même mal formée.
  const code = error instanceof Error && "code" in error ? String(error.code) : "";
  console.error(
    code === "42P01"
      ? "Historique indisponible. Vérifier les migrations de la base ciblée."
      : "Audit impossible. Vérifier la connexion et les options [--as-of YYYY-MM-DD] [--json].",
  );
  process.exitCode = 1;
});
