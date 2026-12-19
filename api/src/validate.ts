import { isAddress, isDecimal, isHash, normalizeAddress, normalizeHash, type Address, type Hex } from "@p33/shared";
import { ApiError } from "./errors.js";

export function parseBlockNumber(raw: string): number {
  if (!isDecimal(raw)) throw new ApiError("INVALID_NUMBER", "numéro de bloc invalide");
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new ApiError("INVALID_NUMBER", "numéro de bloc hors limites");
  }
  return value;
}

export function parseHash(raw: string, code: "INVALID_HASH" | "INVALID_INPUT" = "INVALID_HASH"): Hex {
  if (!isHash(raw)) throw new ApiError(code, "hash invalide (0x + 64 hexadécimaux attendu)");
  const normalized = normalizeHash(raw);
  if (normalized === null) throw new ApiError(code, "hash invalide");
  return normalized;
}

export function parseAddress(raw: string, code: "INVALID_ADDRESS" | "INVALID_INPUT" = "INVALID_ADDRESS"): Address {
  if (!isAddress(raw)) {
    throw new ApiError(code, "adresse invalide (0x + 40 hexadécimaux attendue)");
  }
  const normalized = normalizeAddress(raw);
  if (normalized === null) throw new ApiError(code, "adresse invalide");
  return normalized;
}

export function optionalBlockNumber(raw: unknown, name: string): number | null {
  if (raw === undefined || raw === "") return null;
  if (typeof raw !== "string" || !isDecimal(raw)) {
    throw new ApiError("INVALID_INPUT", `${name} doit être un entier positif`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new ApiError("INVALID_INPUT", `${name} hors limites`);
  }
  return value;
}

export function optionalAddress(raw: unknown): Address | null {
  if (raw === undefined || raw === "") return null;
  if (typeof raw !== "string") throw new ApiError("INVALID_INPUT", "address invalide");
  return parseAddress(raw, "INVALID_INPUT");
}

export function singleQuery(raw: unknown, name: string): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== "string") throw new ApiError("INVALID_INPUT", `${name} doit être une chaîne`);
  return raw;
}
