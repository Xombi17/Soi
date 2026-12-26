import type { CircleStatus } from "./circle.ts";
import type { Transfer } from "./store.ts";

export const STUCK_MS = 3 * 60_000;

/** What has been read so far. A missing field has not been read. */
export type Seen = {
  sent?: "success" | "reverted";
  /** Null when Circle has not seen the transaction. */
  circle?: CircleStatus | null;
  mint?: "success" | "reverted";
  finish?: "success" | "reverted";
  /** The destination chain has taken this message already. */
  used?: boolean;
};

export type Step =
  /** No hash: the wallet may or may not have sent it. */
  | "looking"
  | "sent"
  | "confirming"
  | "moving"
  | "arrived"
  | "failed";

export type Progress = { step: Step; canFinish: boolean; slow: boolean };

const at = (step: Step, more: Partial<Progress> = {}): Progress => ({ step, canFinish: false, slow: false, ...more });

export function progress(t: Pick<Transfer, "state" | "hash" | "createdAt">, seen: Seen, now: number): Progress {
  const { circle } = seen;
  if (t.state) return at(t.state);
  // Each of these is the destination chain's own word that the USDC is there.
  if (seen.finish === "success" || seen.used) return at("arrived");
  if (circle?.complete && circle.forwardState === "COMPLETE" && seen.mint === "success") return at("arrived");
  if (!t.hash) return at("looking");
  if (!circle) return seen.sent === "reverted" ? at("failed") : at("sent");
  const slow = !!circle.delayReason;
  if (!circle.complete) return at("confirming", { slow });
  const failing = !!circle.forwardState && circle.forwardState !== "PENDING" && circle.forwardState !== "COMPLETE";
  const canFinish = !!circle.message && !!circle.attestation && (failing || now - t.createdAt >= STUCK_MS);
  return at("moving", { slow, canFinish });
}

/** Undefined once there is nothing left to watch. */
export function pollDelay(step: Step, age: number): number | undefined {
  if (step === "arrived" || step === "failed") return undefined;
  if (age >= 10 * 60_000) return 30_000;
  if (age >= 60_000 || step === "looking") return 8_000;
  return 2_500;
}
