/**
 * Normalisation des identifiants de chaîne.
 *
 * Règle du projet : tout est stocké en minuscules, comparé en minuscules, et
 * affiché en checksummed côté front (via `viem`). Ces fonctions ne dépendent
 * d'aucune librairie pour rester utilisables par l'indexeur, l'API et le web.
 */

import type { Address, Hex } from "./api.js";

const HASH_RE = /^0x[0-9a-fA-F]{64}$/;
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const BYTES_RE = /^0x([0-9a-fA-F]{2})*$/;
const DECIMAL_RE = /^(0|[1-9][0-9]*)$/;

export function isHash(value: string): boolean {
  return HASH_RE.test(value);
}

export function isAddress(value: string): boolean {
  return ADDRESS_RE.test(value);
}

export function isBytes(value: string): boolean {
  return BYTES_RE.test(value);
}

/** Chiffres décimaux uniquement : `007` est refusé, il masque une saisie douteuse. */
export function isDecimal(value: string): boolean {
  return DECIMAL_RE.test(value);
}

export function normalizeHash(value: string): Hex | null {
  return isHash(value) ? (value.toLowerCase() as Hex) : null;
}

export function normalizeAddress(value: string): Address | null {
  return isAddress(value) ? (value.toLowerCase() as Address) : null;
}

/** `0x` + 32 octets de zéros, parent du bloc genesis. */
export const ZERO_HASH = `0x${"0".repeat(64)}` as Hex;

export function isZeroHash(value: string): boolean {
  return value.toLowerCase() === ZERO_HASH;
}

/**
 * Parse un entier décimal en `bigint` sans passer par `number` (une saisie
 * utilisateur peut dépasser 2^53). Retourne `null` si la forme est invalide.
 */
export function parseDecimal(value: string): bigint | null {
  return isDecimal(value) ? BigInt(value) : null;
}
