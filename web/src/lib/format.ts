import { getAddress } from "viem";

export function checksum(address: string): string {
  try {
    return getAddress(address);
  } catch {
    return address;
  }
}

export function shortHex(value: string, head = 8, tail = 6): string {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function formatEth(wei: string): string {
  const value = BigInt(wei);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / 10n ** 18n;
  const frac = (abs % 10n ** 18n).toString().padStart(18, "0").replace(/0+$/, "");
  const body = frac.length > 0 ? `${whole}.${frac}` : whole.toString();
  return `${negative ? "-" : ""}${body} ETH`;
}

export function formatGwei(wei: string): string {
  const value = BigInt(wei);
  const whole = value / 10n ** 9n;
  const frac = (value % 10n ** 9n).toString().padStart(9, "0").replace(/0+$/, "");
  const body = frac.length > 0 ? `${whole}.${frac}` : whole.toString();
  return `${body} gwei`;
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("fr-FR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatInteger(value: string | number): string {
  try {
    return BigInt(value).toLocaleString("fr-FR");
  } catch {
    return String(value);
  }
}

export function gasPercent(used: string, limit: string): string {
  const usedBig = BigInt(used);
  const limitBig = BigInt(limit);
  if (limitBig === 0n) return "0";
  const basisPoints = (usedBig * 10_000n) / limitBig;
  return (Number(basisPoints) / 100).toFixed(2);
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Erreur inconnue";
}
