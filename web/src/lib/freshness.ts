import type { StatusResponse } from "@p33/shared";
import { formatDate } from "./format";
import type { LiveState } from "./ws";

const STOPPED_AFTER_MS = 60_000;
/** Entre deux lectures, la chaîne a normalement un ou deux blocs d'avance. */
const NORMAL_LAG = 2;

/** Ce que le site peut affirmer sur ses données : être connecté à l'API ne les rend pas récentes. */
export function freshness(
  connection: LiveState,
  status: Pick<StatusResponse, "lastSyncAt" | "lag"> | undefined,
  now: number,
): { tone: "good" | "wait" | "bad"; label: string } {
  if (connection === "offline") return { tone: "bad", label: "Hors ligne" };
  if (connection === "connecting" || status === undefined) return { tone: "wait", label: "Connexion…" };
  if (status.lastSyncAt === null) return { tone: "wait", label: "En attente du premier bloc" };
  if (now - new Date(status.lastSyncAt).getTime() > STOPPED_AFTER_MS) {
    return { tone: "bad", label: `Données arrêtées au ${formatDate(status.lastSyncAt)}` };
  }
  if (status.lag !== null && status.lag > NORMAL_LAG) return { tone: "wait", label: `Retard de ${status.lag} bloc(s)` };
  return { tone: "good", label: "À jour" };
}
