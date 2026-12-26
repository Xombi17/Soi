// What the ruling page shows beside the split, read from what the court's contracts logged.
import type { Hex } from "@ethcm/api";

const MAX_CLAIM = 5_000;
const MAX_REASONING = 20_000;

/** The words of one evidence document. Ours also carries the terms, so only the quoted claim is taken from it. */
export function claimOf(document: string): string | undefined {
  let description: unknown;
  try {
    description = (JSON.parse(document) as { description?: unknown } | null)?.description;
  } catch {
    return undefined;
  }
  if (typeof description !== "string") return undefined;
  let text = description;
  if (description.startsWith("## Payer's claim")) {
    const lines = description.split("\n");
    const from = lines.findIndex((line) => line.startsWith(">"));
    if (from < 0) return undefined;
    let to = from;
    while (lines[to]?.startsWith(">")) to++;
    text = lines.slice(from, to).map((line) => line.replace(/^> ?/, "")).join("\n");
  }
  return text.trim().slice(0, MAX_CLAIM) || undefined;
}

type Logged = { blockNumber: bigint; logIndex: number };
export type EvidenceLog = Logged & { party: Hex; document: string };
export type VoteLog = Logged & { choice: bigint; justification: string };

type Side = "payer" | "seller";
export type CourtCase = { claim?: string; statement?: string; late: { by: Side; text: string }[]; reason?: string; reasoning?: string };

const inOrder = (a: Logged, b: Logged) => (a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1);

export function caseOf({ payer, seller, ruling }: { payer: Hex; seller: Hex; ruling: number }, evidence: readonly EvidenceLog[], votes: readonly VoteLog[]): CourtCase {
  const won = votes.filter((v) => v.choice === BigInt(ruling)).sort(inOrder);
  const last = won.at(-1);
  const texts: Record<Side, string[]> = { payer: [], seller: [] };
  const late: CourtCase["late"] = [];
  for (const e of [...evidence].sort(inOrder)) {
    // Anyone can submit evidence to a dispute, so only the two parties are heard.
    const party = e.party.toLowerCase();
    const by: Side | undefined = party === payer.toLowerCase() ? "payer" : party === seller.toLowerCase() ? "seller" : undefined;
    const text = by && claimOf(e.document);
    if (!by || !text) continue;
    // The juror cannot have read what came after the vote, so it is not shown as part of the case.
    if (last && inOrder(e, last) > 0) late.push({ by, text });
    else texts[by].push(text);
  }
  const reasoning = won.find((v) => v.justification.trim())?.justification.trim().slice(0, MAX_REASONING);
  return {
    claim: texts.payer.join("\n\n") || undefined,
    statement: texts.seller.join("\n\n") || undefined,
    late,
    reason: reasoning?.split(/\r?\n\s*\n/)[0].trim(),
    reasoning,
  };
}
