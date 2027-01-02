/**
 * Prépare un environnement E2E reproductible :
 *   1. recrée la base de test (TEST_DATABASE_URL) avec migrations et fixtures ;
 *   2. démarre l'API (port 4000) et le frontend (build + preview sur 4173).
 *
 * Le serveur de chaîne n'est pas requis : les fixtures couvrent F1-F4 et le test
 * live insère un bloc directement en base pour vérifier le WebSocket.
 */
import { spawn, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { prepareTestDatabase } from "../db/test-database.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
// Lancé avec node : sous Windows, vite est un .cmd que spawn ne sait pas exécuter.
const vite = join(root, "node_modules/vite/bin/vite.js");

const databaseUrl = await prepareTestDatabase();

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
const build = spawnSync(process.execPath, [vite, "build", "web"], { cwd: root, env, stdio: "inherit" });
if (build.status !== 0) throw new Error("le site n'a pas pu être construit");

const api = spawn(process.execPath, ["--import", "tsx", "api/src/server.ts"], { cwd: root, env, stdio: "inherit" });
// Playwright n'attend que le site : ne le démarrer qu'une fois l'API prête.
while (!(await fetch(`${env.VITE_API_URL}/status`).then((response) => response.ok, () => false))) {
  if (api.exitCode !== null) throw new Error("l'API s'est arrêtée au démarrage");
  await new Promise((resolve) => setTimeout(resolve, 100));
}
const web = spawn(process.execPath, [vite, "preview", "web", "--port", webPort], { cwd: root, env, stdio: "inherit" });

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
