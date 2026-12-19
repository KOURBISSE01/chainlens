import { createViemChainSource } from "./chain.js";
import { describeConfig, loadConfig } from "./config.js";
import { createPostgresPool, PostgresStore } from "./db.js";
import { SyncError } from "./errors.js";
import { tryAcquireAdvisoryLock, type HeldAdvisoryLock } from "./lock.js";
import { SyncService, type SyncResult } from "./sync.js";

function log(level: "info" | "error", message: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({
    time: new Date().toISOString(),
    level,
    message,
    ...fields,
  });
  if (level === "error") console.error(line);
  else console.log(line);
}

function sanitizeMessage(message: string): string {
  return message.replace(/\b(?:https?|postgres(?:ql)?):\/\/[^\s"'<>]+/gi, "[url]");
}

function describeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return { name: error.name, message: sanitizeMessage(error.message) };
  }
  return { name: "Error", message: sanitizeMessage(String(error)) };
}

function serializeResult(result: SyncResult): Record<string, unknown> {
  return {
    status: result.status,
    observedHead: result.observedHead.toString(),
    indexedHead: result.indexedHead === null ? null : result.indexedHead.toString(),
    finalizedNumber: result.finalizedNumber === null ? null : result.finalizedNumber.toString(),
    appliedBlocks: result.appliedBlocks,
    reorg: result.reorg,
    forkNumber: result.forkNumber === null ? null : result.forkNumber.toString(),
  };
}

async function main(): Promise<void> {
  const config = loadConfig();
  log("info", "configuration de l'indexeur chargée", describeConfig(config));

  const pool = createPostgresPool(config.databaseUrl);
  const chain = createViemChainSource(config);
  const store = new PostgresStore(pool);
  const service = new SyncService({ chain, store, config });

  let stopping = false;
  let sleepTimer: NodeJS.Timeout | null = null;
  let wakeSleep: (() => void) | null = null;

  const requestStop = (signal: string): void => {
    if (stopping) return;
    stopping = true;
    log("info", "arrêt demandé", { signal });
    if (sleepTimer !== null) clearTimeout(sleepTimer);
    sleepTimer = null;
    const wake = wakeSleep;
    wakeSleep = null;
    wake?.();
  };
  const onSigint = (): void => requestStop("SIGINT");
  const onSigterm = (): void => requestStop("SIGTERM");
  process.once("SIGINT", onSigint);
  process.once("SIGTERM", onSigterm);

  const sleep = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      wakeSleep = resolve;
      sleepTimer = setTimeout(() => {
        sleepTimer = null;
        wakeSleep = null;
        resolve();
      }, ms);
    });

  let lock: HeldAdvisoryLock | null = null;
  let lastLogKey = "";
  try {
    lock = await tryAcquireAdvisoryLock(pool, config.lockId);
    if (!lock) {
      log("error", "verrou consultatif déjà détenu par un autre indexeur", {
        lockId: config.lockId.toString(),
      });
      process.exitCode = 1;
      return;
    }

    while (!stopping) {
      try {
        const result = await service.syncOnce();
        const key = JSON.stringify(serializeResult(result));
        if (result.appliedBlocks > 0 || result.reorg !== "none" || key !== lastLogKey) {
          log("info", "synchronisation", serializeResult(result));
          lastLogKey = key;
        }
      } catch (error) {
        log("error", "échec de synchronisation", { error: describeError(error) });
        if (error instanceof SyncError) {
          process.exitCode = 1;
          break;
        }
      }
      if (stopping) break;
      await sleep(config.pollIntervalMs);
    }
  } finally {
    process.removeListener("SIGINT", onSigint);
    process.removeListener("SIGTERM", onSigterm);
    if (lock !== null) {
      try {
        await lock.release();
      } catch (error) {
        log("error", "échec de libération du verrou", { error: describeError(error) });
      }
    }
    try {
      await pool.end();
    } catch (error) {
      log("error", "échec de fermeture du pool PostgreSQL", { error: describeError(error) });
    }
  }
}

main().catch((error: unknown) => {
  log("error", "démarrage de l'indexeur impossible", { error: describeError(error) });
  process.exitCode = 1;
});
