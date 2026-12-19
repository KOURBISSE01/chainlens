/**
 * Classification d'une saisie de recherche (F2).
 *
 * Un hash de bloc et un hash de transaction ont le même format : on classe en
 * `transaction` et l'API tente la transaction puis, si absente, le bloc.
 * L'ordre de test importe : hash avant adresse.
 */

import type { SearchResponse } from "./api.js";
import { isAddress, isDecimal, isHash, normalizeAddress, normalizeHash } from "./hex.js";

export type Classification =
  | { ok: true; value: SearchResponse }
  | { ok: false; reason: "empty" | "too_long" | "invalid" };

export const MAX_QUERY_LENGTH = 128;

export function classify(raw: string): Classification {
  const q = raw.trim();

  if (q.length === 0) return { ok: false, reason: "empty" };
  if (q.length > MAX_QUERY_LENGTH) return { ok: false, reason: "too_long" };

  if (isDecimal(q)) {
    return { ok: true, value: { kind: "block", target: q } };
  }

  if (isHash(q)) {
    const hash = normalizeHash(q);
    if (hash) return { ok: true, value: { kind: "transaction", target: hash } };
  }

  if (isAddress(q)) {
    const address = normalizeAddress(q);
    if (address) return { ok: true, value: { kind: "address", target: address } };
  }

  return { ok: false, reason: "invalid" };
}
