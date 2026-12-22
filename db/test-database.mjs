/**
 * Base dédiée aux tests API et E2E : ils vident et modifient les tables, donc
 * ils n'utilisent jamais DATABASE_URL (la base de développement).
 */
import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";

const DEFAULT_URL = "postgres://explorer:explorer@127.0.0.1:5432/explorer_test";

/** URL de la base de test ; refuse toute base dont le nom ne finit pas par `_test`. */
export function testDatabaseUrl(env = process.env) {
  const url = env.TEST_DATABASE_URL?.trim() || DEFAULT_URL;
  const name = databaseName(url);
  if (!/^[A-Za-z0-9_]+_test$/.test(name)) {
    throw new Error(`TEST_DATABASE_URL doit viser une base suffixée par _test (reçu : « ${name} »)`);
  }
  return url;
}

function databaseName(url) {
  return new URL(url).pathname.slice(1);
}

async function withClient(connectionString, work) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Crée la base si besoin, puis repart d'un schéma neuf avec les fixtures. */
export async function prepareTestDatabase(env = process.env) {
  const url = testDatabaseUrl(env);
  const name = databaseName(url);
  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  await withClient(adminUrl.toString(), async (client) => {
    const found = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (found.rowCount === 0) await client.query(`CREATE DATABASE "${name}"`);
  });

  const migrations = new URL("./migrations/", import.meta.url);
  await withClient(url, async (client) => {
    await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    for (const file of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) {
      await client.query(readFileSync(new URL(file, migrations), "utf8"));
    }
    await client.query(readFileSync(new URL("./fixtures.sql", import.meta.url), "utf8"));
  });
  return url;
}
