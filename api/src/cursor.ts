import { ApiError } from "./errors.js";

export interface CursorEnvelope {
  v: 1;
  /** Hash du tip au moment de l'émission du curseur, `null` si aucun bloc indexé. */
  a: string | null;
  [key: string]: unknown;
}

export function encodeCursor(anchor: string | null, keys: Record<string, unknown>): string {
  const envelope: CursorEnvelope = { v: 1, a: anchor, ...keys };
  return Buffer.from(JSON.stringify(envelope), "utf8").toString("base64url");
}

export function decodeCursor(raw: string): CursorEnvelope {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
  } catch {
    throw new ApiError("INVALID_CURSOR", "curseur illisible");
  }
  if (typeof parsed !== "object" || parsed === null || !("v" in parsed) || !("a" in parsed)) {
    throw new ApiError("INVALID_CURSOR", "curseur invalide");
  }
  if (parsed.v !== 1 || !(parsed.a === null || typeof parsed.a === "string")) {
    throw new ApiError("INVALID_CURSOR", "curseur invalide");
  }
  return { ...parsed, v: 1, a: parsed.a };
}

export function cursorInt(cursor: CursorEnvelope, key: string): number {
  const value = cursor[key];
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new ApiError("INVALID_CURSOR", `curseur invalide (${key})`);
  }
  return value;
}
