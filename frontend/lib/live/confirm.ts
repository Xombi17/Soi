import type { Hex } from "@ethcm/api";
import { CHAIN_STATUS } from "./settle.ts";

export type Confirmed =
  | { kind: "mined"; hash: Hex }
  /** The chain has no such order and never will: no tUSD moved. */
  | { kind: "nothing" }
  | { kind: "refunded" }
  | { kind: "gone" }
  | { kind: "aborted" };

export type Mined = { status: "success" | "reverted"; hash: Hex; replaced?: "cancelled" | "replaced" | "repriced" };

export type ConfirmOptions = {
  payment: () => { txHash?: Hex; expiry: bigint } | undefined;
  /** Rejects when the transaction is not mined in time. */
  receipt: (hash: Hex) => Promise<Mined>;
  chainStatus: () => Promise<number>;
  find: () => Promise<Hex | undefined>;
  onHash: (hash: Hex) => void;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  signal?: AbortSignal;
};

// Past the expiry by this much, a payment still waiting can only revert.
const EXPIRY_GRACE_MS = 60_000;
const RETRY_MS = 5_000;

/** Finds the mined transaction of a payment that may have been sent. Never gives up on its own. */
export async function confirmPayment({ payment, receipt, chainStatus, find, onHash, sleep, now, signal }: ConfirmOptions): Promise<Confirmed> {
  while (!signal?.aborted) {
    const p = payment();
    if (!p) return { kind: "gone" };
    let failed = false;
    if (p.txHash) {
      try {
        const r = await receipt(p.txHash);
        if (signal?.aborted) break;
        if (r.hash !== p.txHash) onHash(r.hash);
        if (r.status === "success" && r.replaced !== "cancelled" && r.replaced !== "replaced") return { kind: "mined", hash: r.hash };
        // "replaced" is a different tx that took the nonce: this payment tx can never mine.
        failed = r.status === "reverted" || r.replaced === "cancelled" || r.replaced === "replaced";
      } catch {
        // Not mined yet, or the RPC is down: the order on chain tells which.
      }
    }
    try {
      const status = await chainStatus();
      if (signal?.aborted) break;
      if (status === CHAIN_STATUS.Refunded) return { kind: "refunded" };
      if (status !== CHAIN_STATUS.None) {
        const hash = await find();
        if (signal?.aborted) break;
        if (hash) {
          onHash(hash);
          return { kind: "mined", hash };
        }
      } else if (failed || now() > Number(p.expiry) * 1000 + EXPIRY_GRACE_MS) return { kind: "nothing" };
    } catch {
      // Unknown is not "nothing": ask again.
    }
    if (signal?.aborted) break;
    await sleep(RETRY_MS);
  }
  return { kind: "aborted" };
}
