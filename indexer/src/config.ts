export interface Config {
  chainId: number;
  expectedGenesis: string | undefined;
  networkName: string;
  rpcUrl: string;
  databaseUrl: string;
  startBlock: number;
  confirmations: number;
  pollMs: number;
  timeoutMs: number;
  retries: number;
  lockId: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  function integer(name: string, fallback: number, min = 0): number {
    const raw = env[name]?.trim();
    if (!raw) return fallback;
    const value = Number(raw);
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min) {
      throw new Error(`${name} : entier attendu (minimum ${min})`);
    }
    return value;
  }

  const expectedGenesis = env.EXPECTED_GENESIS_HASH?.trim().toLowerCase();
  if (expectedGenesis && !/^0x[0-9a-f]{64}$/.test(expectedGenesis)) {
    throw new Error("EXPECTED_GENESIS_HASH invalide");
  }
  const chainId = integer("CHAIN_ID", 31337);
  return {
    chainId,
    expectedGenesis,
    networkName: env.NETWORK_NAME ?? `Anvil ${chainId}`,
    rpcUrl: env.RPC_URL ?? "http://127.0.0.1:8545",
    databaseUrl: env.DATABASE_URL ?? "postgres://explorer:explorer@127.0.0.1:5432/explorer",
    startBlock: integer("START_BLOCK", 0),
    confirmations: integer("CONFIRMATIONS", 12),
    pollMs: integer("POLL_INTERVAL_MS", 1000, 1),
    timeoutMs: integer("RPC_TIMEOUT_MS", 10000, 1),
    retries: integer("RPC_MAX_RETRIES", 5),
    lockId: integer("INDEXER_LOCK_ID", 33001),
  };
}

