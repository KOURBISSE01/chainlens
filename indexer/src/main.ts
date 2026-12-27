import { setTimeout as delay } from "node:timers/promises";
import { BaseError } from "viem";
import { loadConfig } from "./config.js";
import { openIndexer } from "./indexer.js";
import { ChainChanged } from "./ingest.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const once = process.argv.includes("--once");
  const controller = new AbortController();
  const { signal } = controller;
  process.once("SIGTERM", () => controller.abort());
  process.once("SIGINT", () => controller.abort());
  const indexer = await openIndexer(config);
  try {
    console.log(`Indexeur ${config.networkName} : synchronisation depuis #${config.startBlock}`);
    while (!signal.aborted) {
      try {
        const start = performance.now();
        const count = await indexer.sync(signal);
        if (count || once) console.log(`${count} blocs indexés en ${Math.round(performance.now() - start)} ms`);
      } catch (error) {
        // viem a déjà épuisé ses retries HTTP. Ne jamais masquer une erreur SQL ou d'identité.
        if (once || !(error instanceof BaseError || error instanceof ChainChanged)) throw error;
        console.warn(error instanceof BaseError ? error.shortMessage : error.message);
      }
      if (once || signal.aborted) break;
      try {
        await delay(config.pollMs, undefined, { signal });
      } catch (error) {
        if (!signal.aborted) throw error;
      }
    }
  } finally {
    await indexer.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof BaseError ? error.shortMessage : String(error));
  process.exitCode = 1;
});
