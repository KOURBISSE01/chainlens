import type { FastifyInstance } from "fastify";
import type { StatusResponse } from "@p33/shared";
import type { Queryable } from "../db.js";
import { requireChainState } from "../db.js";
import type { Rpc } from "../rpc.js";
import { statusResponse } from "../mappers.js";

export function registerStatusRoute(
  app: FastifyInstance,
  deps: { db: Queryable; rpc: Rpc },
): void {
  const { db, rpc } = deps;

  app.get("/api/status", async (): Promise<StatusResponse> => {
    const state = await requireChainState(db);
    // La tête observée vient de la chaîne quand le RPC répond ; sinon on garde
    // la dernière valeur persistée par l'indexeur (pas d'erreur 503 sur /status).
    let observedHead = state.observedHead;
    try {
      observedHead = await rpc.blockNumber();
    } catch {
      // fallback sur observed_head en base
    }
    return statusResponse({ ...state, observedHead });
  });
}
