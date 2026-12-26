import type { Hex, OrderStatus, Receipt, SettleRequest, SettleResponse } from "@ethcm/api";
import { ApiFailure, settle as postSettle, type ApiFailureCode } from "./api.ts";

export type SettleOutcome = { status: "settled" | "refunded" | "expired" | "stuck" | "aborted"; receipt?: Receipt };

export type SettleOptions = {
  orderId: Hex;
  txHash: Hex;
  signal?: AbortSignal;
  onStatus?: (status: OrderStatus) => void;
  settle?: (body: SettleRequest, signal?: AbortSignal) => Promise<SettleResponse>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

export const SETTLE_LIMIT_MS = 240_000;
const RETRY_MS = 5_000;
const SLOW_MS = 75_000;

/**
 * When settling counts as slow, in milliseconds. The block's time survives a reload;
 * the device's own sighting covers a clock that is behind the chain's.
 */
export const slowAt = (seenAt: number, blockAt = seenAt) => Math.min(seenAt, blockAt) + SLOW_MS;
const BUSY_MS = 15_000;
const RETRY_CODES: readonly ApiFailureCode[] = ["TX_NOT_FOUND", "CHAIN_ERROR", "BUSY", "OFFLINE"];

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Settles with `work`, or resolves to undefined as soon as the signal aborts. */
function unlessAborted<T>(work: Promise<T>, signal?: AbortSignal): Promise<T | undefined> {
  if (!signal) return work;
  return new Promise((resolve, reject) => {
    const abort = () => resolve(undefined);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

/** Calls settle until the order is finished. An API failure is never thrown; it ends in the outcome. */
export async function settleUntilDone({
  orderId, txHash, signal, onStatus, settle = postSettle, sleep = delay, now = Date.now,
}: SettleOptions): Promise<SettleOutcome> {
  const deadline = now() + SETTLE_LIMIT_MS;
  while (!signal?.aborted) {
    let wait = RETRY_MS;
    try {
      const response = await unlessAborted(settle({ orderId, txHash }, signal), signal);
      if (!response || signal?.aborted) break;
      const { status, receipt } = response;
      onStatus?.(status);
      if (status === "refunded") return { status, receipt };
      // The API can briefly answer "settled" before it has the receipt.
      if (status === "settled" && receipt) return { status, receipt };
    } catch (error) {
      if (signal?.aborted) break;
      const code = error instanceof ApiFailure ? error.code : undefined;
      if (code === "QUOTE_EXPIRED") return { status: "expired" };
      if (!code || !RETRY_CODES.includes(code)) return { status: "stuck" };
      if (code === "BUSY") wait = BUSY_MS;
    }
    const left = deadline - now();
    if (left <= 0) return { status: "stuck" };
    await unlessAborted(sleep(Math.min(wait, left)), signal);
    if (!signal?.aborted && now() >= deadline) return { status: "stuck" };
  }
  return { status: "aborted" };
}

/** The contract's `Status` enum. */
export const CHAIN_STATUS = { None: 0, Paid: 1, Processing: 2, Settled: 3, Refunded: 4 } as const;

export type ChainOrder = {
  payer: Hex;
  tokenAmount: bigint;
  refundableAt: bigint;
  processingAt: bigint;
  status: number;
};

/** Names the tuple that `orders(orderId)` returns. */
export const toChainOrder = (
  [payer, tokenAmount, refundableAt, processingAt, status]: readonly [Hex, bigint, bigint, bigint, number],
): ChainOrder => ({ payer, tokenAmount, refundableAt, processingAt, status });

/** `at` and `now` are milliseconds. */
export type RefundState = { kind: "ready" } | { kind: "wait"; at: number } | { kind: "never" };

/** Whether the payer may call `refund` (spec 3.1). */
export function refundState(
  order: Pick<ChainOrder, "status" | "refundableAt" | "processingAt">,
  now: number,
  processingTimeout: bigint,
): RefundState {
  let from: bigint;
  if (order.status === CHAIN_STATUS.Paid) from = order.refundableAt;
  // The contract wants the time to be strictly past the timeout.
  else if (order.status === CHAIN_STATUS.Processing) from = order.processingAt + processingTimeout + 1n;
  else return { kind: "never" };
  const at = Number(from) * 1000;
  return now >= at ? { kind: "ready" } : { kind: "wait", at };
}
