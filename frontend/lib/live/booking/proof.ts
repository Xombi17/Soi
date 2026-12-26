// What the ruling page shows beside the split: the ruling's transaction and what the payer wrote.
import type { Hex } from "@ethcm/api";

const MAX_CLAIM = 5_000;

/** The last transaction of a ruled booking is the ruling. */
export function rulingTxOf(v: unknown): Hex | undefined {
  const b = v as { status?: unknown; txHashes?: unknown } | null;
  if (b?.status !== "ruled" || !Array.isArray(b.txHashes)) return undefined;
  const last: unknown = b.txHashes.at(-1);
  return typeof last === "string" && /^0x[0-9a-fA-F]{64}$/.test(last) ? (last as Hex) : undefined;
}

/** The payer's own words: the first run of ">" lines, before the terms the server adds. */
export function claimOf(document: string): string | undefined {
  let description: unknown;
  try {
    description = (JSON.parse(document) as { description?: unknown } | null)?.description;
  } catch {
    return undefined;
  }
  if (typeof description !== "string") return undefined;
  const lines = description.split("\n");
  const from = lines.findIndex((line) => line.startsWith(">"));
  if (from < 0) return undefined;
  let to = from;
  while (lines[to]?.startsWith(">")) to++;
  const claim = lines.slice(from, to).map((line) => line.replace(/^> ?/, "")).join("\n").trim();
  return claim.slice(0, MAX_CLAIM) || undefined;
}
