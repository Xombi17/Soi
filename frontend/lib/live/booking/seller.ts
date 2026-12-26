// The seller's agent, as the booking page sees it. The chain alone says whether a booking is
// accepted; this answer only says what the agent reported.
import type { Hex } from "@ethcm/api";
import { DEMO_SELLER } from "./chain.ts";
import { STATUS, type ChainBooking, type Role } from "./view.ts";

export const RETRY_MS = 4_000;
export const GIVE_UP_MS = 60_000;
const MAX_CHECKS = 10;
const MAX_NAME = 80;
const MAX_NOTE = 200;

export type SellerCheck = { name: string; ok: boolean; note: string };
export type SellerAnswer = { decision: "accepted" | "refused" | "waiting"; checks: SellerCheck[] };

const isDemoSeller = (address: string) => address.toLowerCase() === DEMO_SELLER.toLowerCase();
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

function readCheck(v: unknown): SellerCheck | undefined {
  const c = v as Partial<Record<keyof SellerCheck, unknown>> | null;
  if (typeof c?.name !== "string" || typeof c.ok !== "boolean" || typeof c.note !== "string") return undefined;
  return { name: clip(c.name, MAX_NAME), ok: c.ok, note: clip(c.note, MAX_NOTE) };
}

/** Undefined for anything but a whole, sensible answer from our demo seller's agent. */
export function readAnswer(v: unknown): SellerAnswer | undefined {
  const a = v as { decision?: unknown; seller?: unknown; checks?: unknown; txHash?: unknown } | null;
  const decision = a?.decision;
  if (decision !== "accepted" && decision !== "refused" && decision !== "waiting") return undefined;
  if (typeof a!.seller !== "string" || !isDemoSeller(a!.seller)) return undefined;
  if (a!.txHash !== undefined && !(typeof a!.txHash === "string" && /^0x[0-9a-fA-F]{64}$/.test(a!.txHash))) return undefined;
  if (!Array.isArray(a!.checks) || a!.checks.length > MAX_CHECKS) return undefined;
  const checks = a!.checks.map(readCheck);
  if (checks.some((c) => !c)) return undefined;
  // A refusal has to say why.
  if (decision === "refused" && checks.every((c) => c!.ok)) return undefined;
  return { decision, checks: checks as SellerCheck[] };
}

/** Only the payer's page asks, and only while our demo seller can still accept. */
export function shouldAsk(b: Pick<ChainBooking, "status" | "seller" | "acceptDeadline">, who: Role, now: bigint): boolean {
  return (who === "payer" || who === "both") && b.status === STATUS.Offered && isDemoSeller(b.seller) && now <= b.acceptDeadline;
}

export type Clock = { now(): number; sleep(ms: number): Promise<void>; gone(): boolean };

/** Asks until the agent decides. Undefined means carry on as if there were no agent. */
export async function askSeller(ask: () => Promise<unknown>, { now, sleep, gone }: Clock): Promise<SellerAnswer | undefined> {
  const until = now() + GIVE_UP_MS;
  for (;;) {
    let answer: SellerAnswer | undefined;
    try {
      answer = readAnswer(await ask());
    } catch {
      return undefined;
    }
    if (answer?.decision !== "waiting") return answer;
    if (now() + RETRY_MS > until) return undefined;
    await sleep(RETRY_MS);
    if (gone()) return undefined;
  }
}
