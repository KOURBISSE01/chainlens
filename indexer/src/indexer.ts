import { Client } from "pg";
import { createPublicClient, http, type PublicClient } from "viem";
import type { Config } from "./config.js";
import { atomic, fetchBlock, insertBlock } from "./ingest.js";

export interface Indexer {
  sync(signal?: AbortSignal): Promise<number>;
  close(): Promise<void>;
}

interface State {
  genesis_hash: string;
  chain_id: string;
  coverage_from: string;
  anchor_hash: string | null;
  last_indexed_number: string | null;
  last_indexed_hash: string | null;
  last_finalized_number: string | null;
  observed_head: string | null;
}

async function loadState(db: Client): Promise<State> {
  const { rows } = await db.query<State>("SELECT * FROM chain_state WHERE id = 1");
  if (!rows[0]) throw new Error("État de chaîne absent");
  return rows[0];
}

async function hashAt(rpc: PublicClient, height: number): Promise<string> {
  return (await rpc.getBlock({ blockNumber: BigInt(height) })).hash;
}

async function initialize(db: Client, rpc: PublicClient, config: Config): Promise<void> {
  // Le verrou appartient à cette connexion, pas à une transaction ni à un pool.
  const lock = await db.query("SELECT pg_try_advisory_lock($1) AS acquired", [config.lockId]);
  if (!lock.rows[0].acquired) throw new Error("Verrou indisponible : un indexeur est déjà actif");
  const [chainId, genesis] = await Promise.all([rpc.getChainId(), hashAt(rpc, 0)]);
  if (chainId !== config.chainId) throw new Error(`CHAIN_ID attendu ${config.chainId}, reçu ${chainId}`);
  if (config.expectedGenesis && config.expectedGenesis !== genesis) {
    throw new Error("Genesis différent de EXPECTED_GENESIS_HASH");
  }
  await db.query(
    `INSERT INTO chain_state (chain_id, network_name, genesis_hash, coverage_from)
     VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING`,
    [chainId, config.networkName, genesis, config.startBlock],
  );
  const state = await loadState(db);
  if (Number(state.chain_id) !== chainId || state.genesis_hash !== genesis) {
    throw new Error("Chaîne ou genesis différent de la base : utiliser une base dédiée, sans fixtures");
  }
  if (Number(state.coverage_from) !== config.startBlock) {
    throw new Error(`START_BLOCK incompatible avec coverage_from=${state.coverage_from}`);
  }
}

async function synchronize(db: Client, rpc: PublicClient, config: Config, signal?: AbortSignal): Promise<number> {
  const state = await loadState(db);
  const latest = await rpc.getBlock({ blockTag: "latest" });
  const head = Number(latest.number);
  const start = config.startBlock;
  const oldTip = state.last_indexed_number === null ? start - 1 : Number(state.last_indexed_number);
  let height = Math.max(start - 1, Math.min(oldTip, head));
  let parent = state.last_indexed_hash;
  let anchor = state.anchor_hash;

  // Même à hauteur constante, le dernier bloc peut avoir changé de branche.
  while (height >= start) {
    if (signal?.aborted) return 0;
    const canonical = height === head ? latest.hash : await hashAt(rpc, height);
    if (height !== oldTip) {
      const { rows } = await db.query("SELECT hash FROM blocks WHERE number = $1", [height]);
      parent = rows[0]?.hash;
    }
    if (canonical === parent) break;
    height--;
  }
  if (height < start) {
    if (await hashAt(rpc, 0) !== state.genesis_hash) throw new Error("Genesis modifié pendant la synchronisation");
    anchor = start > 0 && head >= start - 1 ? await hashAt(rpc, start - 1) : null;
    parent = anchor;
  }

  const finalized = (number: number) => {
    const last = Math.min(number, head - config.confirmations);
    return last >= start ? last : null;
  };
  const saveTip = async (number: number, hash: string | null) => {
    await db.query(
      `UPDATE chain_state SET anchor_hash = $1, last_indexed_number = $2, last_indexed_hash = $3,
         observed_head = $4, last_finalized_number = $5, last_sync_at = now(), updated_at = now()
       WHERE id = 1`,
      [anchor, number >= start ? number : null, number >= start ? hash : null, head, finalized(number)],
    );
  };
  if (height < oldTip) {
    await atomic(db, async () => {
      await db.query("DELETE FROM blocks WHERE number > $1", [height]);
      await saveTip(height, parent);
    });
  } else if (height >= head && (state.observed_head !== String(head) || anchor !== state.anchor_hash ||
      state.last_finalized_number !== (finalized(height)?.toString() ?? null))) {
    await saveTip(height, parent);
  } else if (height >= head) {
    // Chaîne au repos : noter la vérification, sinon le site annoncerait des données arrêtées.
    await db.query("UPDATE chain_state SET last_sync_at = now() WHERE id = 1");
  }

  let written = 0;
  for (let number = height + 1; number <= head && !signal?.aborted; number++) {
    const data = await fetchBlock(rpc, number, parent);
    if (number === 0 && data.block.hash !== state.genesis_hash) throw new Error("Genesis modifié");
    await atomic(db, async () => {
      await insertBlock(db, data);
      await saveTip(number, data.block.hash);
    });
    parent = data.block.hash;
    written++;
  }
  return written;
}

export async function openIndexer(config: Config): Promise<Indexer> {
  const rpc: PublicClient = createPublicClient({
    cacheTime: 0,
    transport: http(config.rpcUrl, { timeout: config.timeoutMs, retryCount: config.retries }),
  });
  const db = new Client({ connectionString: config.databaseUrl });
  await db.connect();
  try {
    await initialize(db, rpc, config);
  } catch (error) {
    await db.end();
    throw error;
  }
  let running = false;
  return {
    async sync(signal) {
      if (running) throw new Error("Synchronisation déjà en cours");
      running = true;
      try {
        return await synchronize(db, rpc, config, signal);
      } finally {
        running = false;
      }
    },
    close: () => db.end(),
  };
}
