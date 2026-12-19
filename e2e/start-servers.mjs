/**
 * Prépare un environnement E2E reproductible :
 *   1. applique les migrations et charge les fixtures dans DATABASE_URL ;
 *   2. démarre l'API (port 4000) et le frontend (build + preview sur 4173).
 *
 * Le serveur de chaîne n'est pas requis : les fixtures couvrent F1-F4 et le test
 * live insère un bloc directement en base pour vérifier le WebSocket.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const databaseUrl =
  process.env.DATABASE_URL ?? "postgres://explorer:explorer@127.0.0.1:5432/explorer";

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: "inherit", cwd: root, ...options });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} a échoué (code ${String(result.status)})`);
  }
}

run("bash", ["db/migrate.sh"], { env: { ...process.env, DATABASE_URL: databaseUrl } });
run("psql", [databaseUrl, "-v", "ON_ERROR_STOP=1", "-X", "-q", "-f", "db/fixtures.sql"], {
  env: { ...process.env, DATABASE_URL: databaseUrl },
});

const env = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  PORT: process.env.PORT ?? "4000",
  HOST: "127.0.0.1",
  CORS_ORIGIN: "http://127.0.0.1:4173",
  WS_POLL_MS: "200",
  VITE_API_URL: "http://127.0.0.1:4000/api",
};

if (!existsSync(join(root, "web", "dist", "index.html")) || process.env.E2E_REBUILD === "1") {
  run("npm", ["run", "build", "-w", "@p33/web"], { env });
}

const api = spawn("npx", ["tsx", "api/src/server.ts"], { cwd: root, env, stdio: "inherit" });
const web = spawn(
  "npx",
  ["vite", "preview", "--config", "web/vite.config.ts", "web"],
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
