/** "120.50" with 2 decimals is 12050n. null for signs, exponents or too many decimals. */
export function parseDecimal(value: string, decimals: number): bigint | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return null;
  const [, whole, fraction = ""] = match;
  if (fraction.length > decimals) return null;
  return BigInt(whole! + fraction.padEnd(decimals, "0"));
}

/** Inverse of parseDecimal for non-negative values; always writes all `decimals` places. */
export function formatDecimal(value: bigint, decimals: number): string {
  const digits = value.toString().padStart(decimals + 1, "0");
  if (decimals === 0) return digits;
  return `${digits.slice(0, -decimals)}.${digits.slice(-decimals)}`;
}
