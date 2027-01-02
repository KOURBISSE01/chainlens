/** Démo complète. Anvil et PostgreSQL doivent déjà être disponibles. Ne jamais réinitialiser la base ici. */
import "./env.mjs";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

// Node est lancé directement : sous Windows, npm et vite sont des .cmd que spawn ne sait pas exécuter.
function run(args, cwd = root) {
  const { status } = spawnSync(process.execPath, args, { cwd, stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
}
const indexer = ["--import", "tsx", "indexer/src/main.ts"];
const hardhat = (script) =>
  run(["../node_modules/hardhat/internal/cli/bootstrap.js", "run", script, "--network", "anvil"], `${root}/contracts`);

run(["db/migrate.mjs"]);
// Vérifier l'identité du réseau et de la base avant toute transaction.
run([...indexer, "--once"]);
hardhat("script/deploy.ts");
hardhat("script/seed.ts");
run([...indexer, "--once"]);
if (process.argv.includes("--once")) process.exit(0);

const services = [indexer, ["--import", "tsx", "api/src/server.ts"], ["node_modules/vite/bin/vite.js", "web"]].map(
  (args) => spawn(process.execPath, args, { cwd: root, stdio: "inherit" }),
);
function stop(code) {
  process.exitCode ??= code;
  for (const service of services) service.kill();
}
// Un service arrêté arrête les autres.
for (const service of services) service.once("exit", (code) => stop(code ?? 1));
process.once("SIGINT", () => stop(130));
process.once("SIGTERM", () => stop(143));
