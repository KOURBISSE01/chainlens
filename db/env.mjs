/** Configuration commune aux scripts : `.env` à la racine, sans écraser les variables déjà exportées. */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const envFile = fileURLToPath(new URL("../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

process.env.DATABASE_URL ||= "postgres://explorer:explorer@127.0.0.1:5432/explorer";
process.env.RPC_URL ||= "http://127.0.0.1:8545";
