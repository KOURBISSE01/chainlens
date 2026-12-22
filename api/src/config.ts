export interface Config {
  port: number;
  host: string;
  databaseUrl: string;
  corsOrigins: string[];
  pageSizeDefault: number;
  pageSizeMax: number;
  searchRateLimitPerMin: number;
  wsPollMs: number;
}

function int(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const pageSizeDefault = int(env.PAGE_SIZE_DEFAULT, 25);
  const pageSizeMax = Math.max(pageSizeDefault, int(env.PAGE_SIZE_MAX, 100));
  return {
    port: int(env.PORT, 4000),
    host: env.HOST ?? "0.0.0.0",
    databaseUrl: env.DATABASE_URL ?? "postgres://explorer:explorer@localhost:5432/explorer",
    corsOrigins: (env.CORS_ORIGIN?.trim() || "http://localhost:5173,http://127.0.0.1:5173")
      .split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin !== ""),
    pageSizeDefault,
    pageSizeMax,
    searchRateLimitPerMin: int(env.SEARCH_RATE_LIMIT_PER_MIN, 60),
    wsPollMs: Math.max(100, int(env.WS_POLL_MS, 1000)),
  };
}
