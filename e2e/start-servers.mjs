/**
 * Prépare un environnement E2E reproductible :
 *   1. applique les migrations et charge les fixtures dans DATABASE_URL ;
 *   2. démarre l'API (port 4000) et le frontend (build + preview sur 4173).
 *
 * Le serveur de chaîne n'est pas requis : les fixtures couvrent F1-F4 et le test
 * live insère un bloc directement en base pour vérifier le WebSocket.
 */
import { spawn, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const databaseUrl =
  process.env.DATABASE_URL ?? "postgres://explorer:explorer@127.0.0.1:5432/explorer";

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: "inherit", cwd: root, ...options });
  if (result.status !== 0) {
    throw new Error(`${command} a échoué (code ${String(result.status)})`);
  }
}

run("bash", ["db/migrate.sh"], { env: { ...process.env, DATABASE_URL: databaseUrl } });
// Le script SQL refuse de remplacer un index réel avant de charger les fixtures.
run("psql", ["--dbname", databaseUrl, "-v", "ON_ERROR_STOP=1", "-X", "-q", "-f", "db/fixtures.sql"]);

const apiPort = process.env.PORT ?? "4000";
const webPort = process.env.E2E_WEB_PORT ?? "4173";
const env = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  PORT: apiPort,
  HOST: "127.0.0.1",
  CORS_ORIGIN: `http://127.0.0.1:${webPort}`,
  WS_POLL_MS: "200",
  VITE_API_URL: `http://127.0.0.1:${apiPort}/api`,
  VITE_WS_URL: `ws://127.0.0.1:${apiPort}/ws`,
};

// Les URL sont intégrées au bundle : ne pas réutiliser le build d'un autre serveur.
run("vite", ["build", "web"], { env });

const api = spawn(process.execPath, ["--import", "tsx", "api/src/server.ts"], { cwd: root, env, stdio: "inherit" });
const web = spawn(
  "vite",
  ["preview", "web", "--port", webPort],
  { cwd: root, env, stdio: "inherit" },
);

const shutdown = (signal) => {
  api.kill(signal);
  web.kill(signal);
};
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

const timer = setInterval(() => {
  if (api.exitCode !== null || web.exitCode !== null) {
    shutdown("SIGTERM");
    clearInterval(timer);
    process.exit(1);
  }
}, 500);
timer.unref();

await new Promise(() => {});
