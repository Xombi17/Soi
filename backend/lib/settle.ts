// Spec 3.3. Every step is safe to repeat: the chain status says where to resume, and the store
// only guarantees that an order has one payout record.
import { randomUUID } from "node:crypto";

import type { Hex, OrderResponse, SettleRequest, SettleResponse } from "@ethcm/api";
import { keccak256, toHex } from "viem";

import { getBankRail } from "@/lib/bank";
import type { ChainClient, ChainOrderStatus } from "@/lib/chain";
import { ApiException } from "@/lib/errors";
import { bytes32 } from "@/lib/http";
import { formatDecimal } from "@/lib/money";
import { ORDER_TTL_SECONDS, orderKey, type StoredOrder } from "@/lib/quote";
import type { Store } from "@/lib/store";

const LOCK_SECONDS = 150;
// The chain's clock and ours differ, and a payment sent just before expiry still needs mining.
const EXPIRY_GRACE_SECONDS = 60;

export type SettleDeps = {
  chain: ChainClient;
  store: Store;
  /** Unix seconds. */
  now: () => number;
};

type ReadDeps = Pick<SettleDeps, "chain" | "store">;

type Payout = { ref: string; transRefHash: Hex };

const paymentTxKey = (orderId: Hex) => `${orderKey(orderId)}:paymentTx`;
export const payoutKey = (orderId: Hex) => `payout:${orderId}`;

const isFinal = (status: ChainOrderStatus) => status === "settled" || status === "refunded";

async function loadOrder(store: Store, orderId: string): Promise<StoredOrder> {
  // Checked here because the id becomes part of a store key.
  const id = bytes32.safeParse(orderId);
  const order = id.success ? await store.get<StoredOrder>(orderKey(id.data)) : null;
  if (!order) throw new ApiException("TX_NOT_FOUND", "unknown order");
  return order;
}

async function view({ chain, store }: ReadDeps, order: StoredOrder): Promise<OrderResponse> {
  const { orderId, thbSatang, tokenAmount } = order.quote;
  const { status } = await chain.treasury.getOrder(orderId);
  if (status === "none") return { status: "quoted" };
  if (status !== "settled") return { status };

  const payout = await store.get<Payout>(payoutKey(orderId));
  const paymentTx = await store.get<Hex>(paymentTxKey(orderId));
  if (!payout || !paymentTx) return { status };

  return {
    status,
    receipt: {
      ref: payout.ref,
      thb: formatDecimal(BigInt(thbSatang), 2),
      usdc: formatDecimal(BigInt(tokenAmount), 6),
      rate: order.rate.thbPerUsdc,
      txHash: paymentTx,
      transRefHash: payout.transRefHash,
    },
  };
}

// The record is the simulated payout, keyed by the order id. The bank rail picks the provider
// (local simulator or a sandbox adapter); every provider keeps the DEMO- reference and moves no money.
async function payoutOnce(store: Store, orderId: Hex): Promise<Payout> {
  const existing = await store.get<Payout>(payoutKey(orderId));
  if (existing) return existing;

  const demoRef = `DEMO-${String(await store.incr("payout:seq")).padStart(4, "0")}`;
  const { ref } = await getBankRail().createPayout({ orderId, demoRef });
  // No expiry: an order must never be able to get a second one.
  await store.set(
    payoutKey(orderId),
    { ref, transRefHash: keccak256(toHex(ref)) } satisfies Payout,
    { nx: true },
  );
  const stored = await store.get<Payout>(payoutKey(orderId));
  if (!stored) throw new Error("payout record was not stored");
  return stored;
}

// Kept for the acceptance checks only: losing one must never block a receipt.
async function remember(store: Store, key: string, txHash: Hex): Promise<void> {
  try {
    await store.set(key, txHash, { ex: ORDER_TTL_SECONDS });
  } catch {
    console.warn("could not store a settlement tx hash");
  }
}

/** null means the write failed because the order has already ended. */
async function write(
  chain: ChainClient,
  orderId: Hex,
  send: () => Promise<Hex>,
): Promise<Hex | null> {
  try {
    return await send();
  } catch (e) {
    const { status } = await chain.treasury.getOrder(orderId);
    if (isFinal(status)) return null;
    throw e;
  }
}

async function advance({ chain, store }: ReadDeps, orderId: Hex): Promise<void> {
  const { treasury } = chain;
  const { status } = await treasury.getOrder(orderId);
  if (isFinal(status)) return;
  if (status === "none") {
    throw new ApiException("CHAIN_ERROR", "the payment is not on the contract yet");
  }

  // No payout until markProcessing is mined: from then on the payer cannot take the money back.
  if (status === "paid") {
    const tx = await write(chain, orderId, () => treasury.markProcessing(orderId));
    if (tx === null) return;
    await remember(store, `${orderKey(orderId)}:processingTx`, tx);
  }

  const { transRefHash } = await payoutOnce(store, orderId);
  const tx = await write(chain, orderId, () =>
    treasury.recordSettlement(orderId, transRefHash),
  );
  if (tx !== null) await remember(store, `${orderKey(orderId)}:settlementTx`, tx);
}

export async function settleOrder(
  deps: SettleDeps,
  { orderId, txHash }: SettleRequest,
): Promise<SettleResponse> {
  const { chain, store, now } = deps;
  const order = await loadOrder(store, orderId);
  const { quote } = order;
  const paymentTx = txHash.toLowerCase() as Hex;

  try {
    await chain.treasury.verifyPayment(paymentTx, {
      orderId: quote.orderId,
      payer: quote.payer,
      qrCommitment: quote.qrCommitment,
      thbSatang: BigInt(quote.thbSatang),
      tokenAmount: BigInt(quote.tokenAmount),
    });
  } catch (e) {
    const tooLate =
      e instanceof ApiException &&
      e.code === "TX_NOT_FOUND" &&
      now() > Number(quote.expiry) + EXPIRY_GRACE_SECONDS &&
      (await chain.treasury.getOrder(quote.orderId)).status === "none";
    if (tooLate) throw new ApiException("QUOTE_EXPIRED", "the quote expired with no payment");
    throw e;
  }
  await store.set(paymentTxKey(quote.orderId), paymentTx, { nx: true, ex: ORDER_TTL_SECONDS });

  const lock = `${orderKey(quote.orderId)}:settle`;
  const token = randomUUID();
  const taken = await store.set(lock, token, { nx: true, ex: LOCK_SECONDS });
  // The Redis client retries, so the write can land and its reply be lost: the retry then says no.
  if (!taken && (await store.get<string>(lock)) !== token) return view(deps, order);

  try {
    await advance(deps, quote.orderId);
  } finally {
    // The lock expires by itself, so failing to release it must not replace the outcome.
    await store.releaseLock(lock, token).catch(() => {});
  }
  return view(deps, order);
}

export async function orderStatus(deps: ReadDeps, orderId: string): Promise<OrderResponse> {
  return view(deps, await loadOrder(deps.store, orderId));
}
