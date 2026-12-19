import type { Pool, PoolClient } from "pg";

export interface HeldAdvisoryLock {
  readonly lockId: bigint;
  release(): Promise<void>;
}

class PgAdvisoryLock implements HeldAdvisoryLock {
  private released = false;

  constructor(
    private readonly client: PoolClient,
    readonly lockId: bigint,
  ) {}

  async release(): Promise<void> {
    if (this.released) return;
    this.released = true;
    let failure: unknown = null;
    try {
      await this.client.query("SELECT pg_advisory_unlock($1::bigint)", [
        this.lockId.toString(),
      ]);
    } catch (error) {
      failure = error;
    }
    if (failure !== null) {
      // Ne jamais remettre en pool une connexion dont le verrou est incertain.
      const error = failure instanceof Error ? failure : new Error(String(failure));
      this.client.release(error);
      throw error;
    }
    this.client.release();
  }
}

/**
 * Verrou consultatif PostgreSQL de session : la connexion reste réservée
 * tant que l'indexeur tourne, et le serveur libère le verrou si elle tombe.
 */
export async function tryAcquireAdvisoryLock(
  pool: Pool,
  lockId: bigint,
): Promise<HeldAdvisoryLock | null> {
  const client = await pool.connect();
  try {
    const result = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock($1::bigint) AS locked",
      [lockId.toString()],
    );
    if (result.rows[0]?.locked === true) {
      return new PgAdvisoryLock(client, lockId);
    }
  } catch (error) {
    client.release(error instanceof Error ? error : new Error(String(error)));
    throw error;
  }
  client.release();
  return null;
}
