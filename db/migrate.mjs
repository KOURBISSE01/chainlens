/**
 * Applique les migrations de db/migrations dans l'ordre lexical, sur DATABASE_URL.
 *
 *   npm run db:migrate   # applique les migrations manquantes
 *   npm run db:reset     # recrée le schéma puis applique tout
 *   npm run db:fixtures  # charge les données de test après migration
 *
 * Un fichier déjà appliqué est ignoré (table schema_migrations).
 */
import "./env.mjs";
import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";

const migrations = new URL("./migrations/", import.meta.url);
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  console.log(`base : ${client.database}`);
  if (process.argv.includes("--reset")) {
    await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  }
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version    TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  for (const version of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
    const done = await client.query("SELECT 1 FROM schema_migrations WHERE version = $1", [version]);
    if (done.rowCount) {
      console.log(`skip  ${version}`);
      continue;
    }
    console.log(`apply ${version}`);
    // En cas d'erreur, fermer la connexion annule la transaction.
    await client.query("BEGIN");
    await client.query(readFileSync(new URL(version, migrations), "utf8"));
    await client.query("INSERT INTO schema_migrations(version) VALUES ($1)", [version]);
    await client.query("COMMIT");
  }
  console.log("schéma à jour");
  if (process.argv.includes("--fixtures")) {
    // Le script SQL refuse de remplacer un index réel.
    await client.query(readFileSync(new URL("./fixtures.sql", import.meta.url), "utf8"));
    console.log("fixtures chargées");
  }
} finally {
  await client.end();
}
