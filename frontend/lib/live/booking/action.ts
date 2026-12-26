import type { Hex } from "@ethcm/api";
import { isRejected, mentions } from "../errors.ts";

export type Outcome =
  | { kind: "done"; hash: Hex }
  /** The wallet said no: nothing was sent. */
  | { kind: "declined" }
  /** Nothing changed on chain. `reason` is the contract's, when it gave one. */
  | { kind: "refused"; reason?: string; hash?: Hex }
  /** It may have been sent: read the chain before offering it again. */
  | { kind: "unknown"; hash?: Hex };

export type Mined = { status: "success" | "reverted"; hash: Hex; replaced?: "cancelled" | "replaced" | "repriced" };

export type Steps = {
  simulate: () => Promise<unknown>;
  write: () => Promise<Hex>;
  wait: (hash: Hex) => Promise<Mined>;
  onStage?: (stage: "wallet" | "mining", hash?: Hex) => void;
  /** False once the screen has gone: the wallet is then not asked. */
  wanted?: () => boolean;
  /** How long an allowance error is retried, for an RPC that lags behind an approval. */
  allowanceWaitMs?: number;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};

const RETRY_MS = 2_000;

export function revertReason(error: unknown): string | undefined {
  type Layer = { name?: string; reason?: string; data?: { errorName?: string }; cause?: unknown };
  for (let e = error as Layer | undefined, i = 0; e && i < 10; e = e.cause as Layer | undefined, i++)
    if (e.name === "ContractFunctionRevertedError") return e.reason ?? e.data?.errorName;
  return mentions(error, /insufficient funds/i) ? "insufficient funds" : undefined;
}

/** Simulates, writes and waits. Never rejects; undefined when no longer wanted. */
export async function runSteps({ simulate, write, wait, onStage, wanted = () => true, allowanceWaitMs = 0, sleep, now }: Steps): Promise<Outcome | undefined> {
  let hash: Hex | undefined;
  try {
    for (const until = now() + allowanceWaitMs; ; await sleep(RETRY_MS)) {
      try {
        await simulate();
        break;
      } catch (error) {
        if (!mentions(error, /allowance/i) || now() >= until || !wanted()) throw error;
      }
    }
  } catch (error) {
    return { kind: "refused", reason: revertReason(error) };
  }
  if (!wanted()) return undefined;
  try {
    onStage?.("wallet");
    hash = await write();
    onStage?.("mining", hash);
    const mined = await wait(hash);
    if (mined.replaced === "cancelled") return { kind: "refused", reason: "cancelled in the wallet", hash: mined.hash };
    if (mined.replaced === "replaced") return { kind: "unknown", hash: mined.hash };
    if (mined.status === "success") return { kind: "done", hash: mined.hash };
    // A receipt has no reason; asking again usually gives it.
    const reason = await simulate().then(() => undefined, revertReason);
    return { kind: "refused", reason, hash: mined.hash };
  } catch (error) {
    if (!hash && isRejected(error)) return { kind: "declined" };
    return { kind: "unknown", hash };
  }
}

/** Ignores a call while one runs. A flag, not state: two taps can land in one frame. */
export function oneAtATime() {
  let running = false;
  return async <T>(work: () => Promise<T>): Promise<T | undefined> => {
    if (running) return undefined;
    running = true;
    try {
      return await work();
    } finally {
      running = false;
    }
  };
}
