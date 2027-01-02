import { spawn } from "node:child_process";
import { randomInt, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { Client } from "pg";
import {
  createTestClient, http, publicActions, walletActions, zeroHash,
  type Address, type HttpTransport, type PublicActions, type TestClient, type WalletActions,
} from "viem";
import { foundry } from "viem/chains";
import { beforeEach, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { openIndexer } from "../src/indexer.js";

const migrations = new URL("../../db/migrations/", import.meta.url);
const databaseUrl = process.env.DATABASE_URL ?? "postgres://explorer:explorer@127.0.0.1:5432/explorer";

let rpc: TestClient<"anvil", HttpTransport, typeof foundry, undefined>
  & PublicActions<HttpTransport, typeof foundry, undefined>
  & WalletActions<typeof foundry, undefined>;
let sender: Address;
let db: Client;
let env: NodeJS.ProcessEnv;
let close: (() => Promise<void>) | undefined;

async function start(overrides: NodeJS.ProcessEnv = {}) {
  const indexer = await openIndexer(loadConfig({ ...env, ...overrides }));
  close = () => indexer.close();
  return indexer;
}

async function stop() {
  await close?.();
  close = undefined;
}

beforeEach(async ({ onTestFinished }) => {
  const node = spawn(process.env.ANVIL_BIN ?? "anvil", ["--host", "127.0.0.1", "--port", "0"], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  const closed = Promise.withResolvers<void>();
  node.once("close", () => closed.resolve());
  onTestFinished(async () => {
    node.kill();
    await closed.promise;
  });
  const ready = Promise.withResolvers<string>();
  node.once("error", ready.reject);
  node.once("exit", (code) => ready.reject(new Error(`Arrêt prématuré d'Anvil (${code})`)));
  createInterface({ input: node.stdout }).on("line", (line) => {
    const match = line.match(/127\.0\.0\.1:\d+/);
    if (match) ready.resolve(`http://${match[0]}`);
  });
  const rpcUrl = await ready.promise;
  rpc = createTestClient({ mode: "anvil", chain: foundry, transport: http(rpcUrl), cacheTime: 0 })
    .extend(publicActions)
    .extend(walletActions);
  sender = (await rpc.getAddresses())[0]!;

  const schema = `indexer_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(databaseUrl);
  url.searchParams.set("options", `-csearch_path=${schema}`);
  db = new Client({ connectionString: url.href });
  await db.connect();
  onTestFinished(() => db.end());
  await db.query(`CREATE SCHEMA ${schema}`);
  onTestFinished(async () => {
    await stop();
    await db.query(`DROP SCHEMA ${schema} CASCADE`);
  });
  expect((await db.query("SELECT current_schema() AS name")).rows[0].name).toBe(schema);
  for (const file of (await readdir(migrations)).sort()) {
    if (file.endsWith(".sql")) await db.query(await readFile(new URL(file, migrations), "utf8"));
  }
  env = {
    DATABASE_URL: url.href,
    RPC_URL: rpcUrl,
    CHAIN_ID: "31337",
    NETWORK_NAME: "Anvil",
    START_BLOCK: "0",
    CONFIRMATIONS: "2",
    INDEXER_LOCK_ID: String(randomInt(1_000_000, 2_147_483_647)),
  };
});

// Le constructeur émet LOG1(topic=42, data=CALLVALUE), puis installe un code
// qui exécute REVERT à chaque appel. Aucun artefact ni clé privée nécessaire.
async function deploy(value: bigint) {
  const hash = await rpc.sendTransaction({
    account: sender,
    data: "0x34600052602a60206000a16460006000fd6000526005601bf3",
    gas: 100_000n,
    value,
  });
  return rpc.waitForTransactionReceipt({ hash, pollingInterval: 25 });
}

async function rows(sql: string) {
  return (await db.query(sql)).rows;
}

it("rattrape les blocs, conserve les wei exacts, les statuts et les logs, puis rejoue sans doublon", async () => {
  const value = 9_007_199_254_740_993n;
  const creation = await deploy(value);
  const call = await rpc.sendTransaction({ account: sender, to: creation.contractAddress!, gas: 50_000n });
  await rpc.waitForTransactionReceipt({ hash: call, pollingInterval: 25 });
  await rpc.mine({ blocks: 1 });

  const indexer = await start();
  expect(await indexer.sync()).toBe(4);
  await db.query("UPDATE chain_state SET last_sync_at = 'epoch'");
  expect(await indexer.sync()).toBe(0);
  expect(await rows("SELECT last_sync_at > now() - interval '1 minute' AS fresh FROM chain_state")).toEqual([{ fresh: true }]);
  expect(await rows("SELECT number, transaction_count FROM blocks ORDER BY number")).toEqual([
    { number: "0", transaction_count: 0 },
    { number: "1", transaction_count: 1 },
    { number: "2", transaction_count: 1 },
    { number: "3", transaction_count: 0 },
  ]);
  expect(await rows("SELECT * FROM chain_state")).toMatchObject([
    { observed_head: "3", last_indexed_number: "3", last_finalized_number: "1" },
  ]);
  expect(await rows(`SELECT t.*, gas_used * effective_gas_price AS fee,
    observed_head - block_number + 1 AS confirmations
    FROM transactions t CROSS JOIN chain_state ORDER BY block_number`)).toMatchObject([
    {
      hash: creation.transactionHash,
      block_hash: creation.blockHash,
      from_address: sender.toLowerCase(),
      to_address: null,
      contract_address: creation.contractAddress!.toLowerCase(),
      value_wei: String(value),
      fee: String(creation.gasUsed * creation.effectiveGasPrice),
      status: "success",
      confirmations: "3",
    },
    { hash: call, to_address: creation.contractAddress!.toLowerCase(), status: "reverted", confirmations: "2" },
  ]);
  expect(await rows("SELECT * FROM logs")).toMatchObject([{
    block_hash: creation.blockHash,
    tx_hash: creation.transactionHash,
    address: creation.contractAddress!.toLowerCase(),
    topics: creation.logs[0]!.topics,
    data: creation.logs[0]!.data,
    log_index: 0,
  }]);
});

it("exclut un second écrivain et reprend au bloc suivant après redémarrage", async () => {
  const indexer = await start();
  await indexer.sync();
  await expect(openIndexer(loadConfig(env))).rejects.toThrow();
  await stop();
  await rpc.mine({ blocks: 2 });
  const resumed = await start();
  expect(await resumed.sync()).toBe(2);
  expect(await rows("SELECT * FROM chain_state")).toMatchObject([
    { last_indexed_hash: (await rpc.getBlock()).hash, last_finalized_number: "0" },
  ]);
});

it.each([0, 1])("remplace la branche orpheline et ses logs (recul de tête : %i)", async (depth) => {
  const common = await deploy(1n);
  const id = await rpc.snapshot();
  await deploy(2n);
  if (depth) await rpc.mine({ blocks: depth });
  const indexer = await start();
  expect(await indexer.sync()).toBe(3 + depth);

  await rpc.revert({ id });
  const replacement = await deploy(3n);
  expect(await indexer.sync()).toBe(1);
  expect(await rows("SELECT * FROM blocks ORDER BY number")).toMatchObject([
    { number: "0" }, { hash: common.blockHash }, { hash: replacement.blockHash, parent_hash: common.blockHash },
  ]);
  expect(await rows("SELECT hash FROM transactions ORDER BY block_number")).toEqual([
    { hash: common.transactionHash }, { hash: replacement.transactionHash },
  ]);
  expect(await rows("SELECT tx_hash FROM logs ORDER BY block_number")).toEqual([
    { tx_hash: common.transactionHash }, { tx_hash: replacement.transactionHash },
  ]);
  expect(await rows("SELECT * FROM chain_state")).toMatchObject([
    { observed_head: "2", last_indexed_hash: replacement.blockHash, last_finalized_number: "0" },
  ]);
});

it("ancre une couverture partielle et ne finalise que les blocs couverts", async () => {
  await rpc.mine({ blocks: 3 });
  const anchor = await rpc.getBlock({ blockNumber: 1n });
  const indexer = await start({ START_BLOCK: "2" });
  expect(await indexer.sync()).toBe(2);
  expect(await rows("SELECT number FROM blocks ORDER BY number")).toEqual([{ number: "2" }, { number: "3" }]);
  expect(await rows("SELECT * FROM chain_state")).toMatchObject([
    { coverage_from: "2", anchor_hash: anchor.hash, last_finalized_number: null },
  ]);
  await rpc.mine({ blocks: 1 });
  await indexer.sync();
  expect(await rows("SELECT last_finalized_number FROM chain_state")).toEqual([{ last_finalized_number: "2" }]);
});

it("refuse une autre chaîne et un genesis incompatible, configuré ou déjà enregistré", async () => {
  await expect(start({ CHAIN_ID: "1" })).rejects.toThrow();
  await expect(start({ EXPECTED_GENESIS_HASH: zeroHash })).rejects.toThrow();
  const indexer = await start();
  await indexer.sync();
  await stop();
  await db.query("UPDATE chain_state SET genesis_hash = $1", [zeroHash]);
  await expect(start()).rejects.toThrow();
  expect(await rows("SELECT genesis_hash FROM chain_state")).toEqual([{ genesis_hash: zeroHash }]);
});

it("annule tout le bloc si un log échoue puis permet de le réingérer", async () => {
  const indexer = await start();
  await indexer.sync();
  const tx = await deploy(10n);
  await db.query("ALTER TABLE logs ADD CONSTRAINT reject_log CHECK (false)");
  await expect(indexer.sync()).rejects.toThrow();
  expect(await rows("SELECT number FROM blocks")).toEqual([{ number: "0" }]);
  expect(await rows("SELECT hash FROM transactions")).toEqual([]);
  expect(await rows("SELECT last_indexed_number FROM chain_state")).toEqual([{ last_indexed_number: "0" }]);
  await db.query("ALTER TABLE logs DROP CONSTRAINT reject_log");
  expect(await indexer.sync()).toBe(1);
  expect(await rows("SELECT tx_hash FROM logs")).toEqual([{ tx_hash: tx.transactionHash }]);
});
