import { decodeEventLog, type Abi, type Hex } from "viem";
import type { ContractInfo, RawLog } from "@p33/shared";

export interface DecodedEvent {
  name: string;
  args: Record<string, unknown> | undefined;
}

/** Indexe les ABI connues par adresse (minuscules), en ignorant les ABI vides. */
export function buildAbiIndex(contracts: readonly ContractInfo[]): Map<string, Abi> {
  const index = new Map<string, Abi>();
  for (const contract of contracts) {
    if (contract.abi.length > 0) index.set(contract.address.toLowerCase(), contract.abi as Abi);
  }
  return index;
}

/** Décode un log brut avec l'ABI du contrat émetteur ; `null` si inconnu ou invalide. */
export function decodeLog(log: RawLog, abis: Map<string, Abi>): DecodedEvent | null {
  const abi = abis.get(log.address.toLowerCase());
  if (abi === undefined || log.topics.length === 0) return null;
  try {
    const decoded = decodeEventLog({
      abi,
      topics: log.topics as [Hex, ...Hex[]],
      data: log.data,
    });
    const rawArgs: unknown = decoded.args;
    const args =
      typeof rawArgs === "object" && rawArgs !== null && !Array.isArray(rawArgs)
        ? (rawArgs as Record<string, unknown>)
        : undefined;
    return { name: String(decoded.eventName), args };
  } catch {
    return null;
  }
}

function formatArgValue(value: unknown): string {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "string") {
    return value.length > 24 ? `${value.slice(0, 10)}…${value.slice(-6)}` : value;
  }
  if (Array.isArray(value)) return `[${value.map(formatArgValue).join(", ")}]`;
  return String(value);
}

/** Résumé lisible des arguments décodés, ex. `id=1, owner=0x…, price=…`. */
export function formatDecodedArgs(decoded: DecodedEvent): string {
  if (decoded.args === undefined) return "";
  return Object.entries(decoded.args)
    .map(([key, value]) => `${key}=${formatArgValue(value)}`)
    .join(", ");
}
