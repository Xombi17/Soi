// Spec 3.3. The chain status says where to resume. The store keeps the verified payment and
// guarantees that an order has one payout record.
import { randomUUID } from "node:crypto";

import type { Hex, OrderResponse, OrderStatus, Quote, Receipt, SettleRequest, SettleResponse } from "@ethcm/api";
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
type ReceiptOrder = Pick<StoredOrder["quote"], "orderId" | "thbSatang" | "tokenAmount"> & {
  thbPerUsdc: string;
};
type VerifiedPayment = ReceiptOrder & { paymentTx: Hex };

const paymentTxKey = (orderId: Hex) => `${orderKey(orderId)}:paymentTx`;
const verifiedPaymentKey = (orderId: Hex) => `${orderKey(orderId)}:verifiedPayment`;
export const payoutKey = (orderId: Hex) => `payout:${orderId}`;

const isFinal = (status: ChainOrderStatus) => status === "settled" || status === "refunded";

function checkedId(orderId: string): Hex {
  // Checked here because the id becomes part of a store key.
  const id = bytes32.safeParse(orderId);
  if (!id.success) throw new ApiException("TX_NOT_FOUND", "unknown order");
  return id.data;
}

async function loadQuote(store: Store, id: Hex): Promise<StoredOrder> {
  const order = await store.get<StoredOrder>(orderKey(id));
  if (!order) throw new ApiException("TX_NOT_FOUND", "unknown order");
  return order;
}

function receiptOrder({ quote, rate }: StoredOrder): ReceiptOrder {
  const { orderId, thbSatang, tokenAmount } = quote;
  return { orderId, thbSatang, tokenAmount, thbPerUsdc: rate.thbPerUsdc };
}

async function view(
  { chain, store }: ReadDeps,
  { orderId, thbSatang, tokenAmount, thbPerUsdc }: ReceiptOrder,
  verifiedTx?: Hex,
): Promise<OrderResponse> {
  let { status } = await chain.treasury.getOrder(orderId);
  if (status === "none") status = (await chain.treasury.getPastOrder?.(orderId))?.status ?? "none";
  if (status === "none") return { status: "quoted" };
  if (status !== "settled") return { status };

  const payout = await store.get<Payout>(payoutKey(orderId));
  const paymentTx = verifiedTx ?? (await store.get<Hex>(paymentTxKey(orderId)));
  if (!payout || !paymentTx) return { status };

  return {
    status,
    receipt: {
      ref: payout.ref,
      thb: formatDecimal(BigInt(thbSatang), 2),
      usdc: formatDecimal(BigInt(tokenAmount), 6),
      rate: thbPerUsdc,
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
async function remember({ chain, store }: ReadDeps, key: string, txHash: Hex): Promise<void> {
  try {
    await store.set(key, txHash, chain.mode === "mock" ? { ex: ORDER_TTL_SECONDS } : undefined);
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
    await remember({ chain, store }, `${orderKey(orderId)}:processingTx`, tx);
  }

  const { transRefHash } = await payoutOnce(store, orderId);
  const tx = await write(chain, orderId, () =>
    treasury.recordSettlement(orderId, transRefHash),
  );
  if (tx !== null) await remember({ chain, store }, `${orderKey(orderId)}:settlementTx`, tx);
}

async function verifyAndStore(
  { chain, store, now }: SettleDeps,
  orderId: Hex,
  paymentTx: Hex,
): Promise<VerifiedPayment> {
  const order = await loadQuote(store, orderId);
  const { quote } = order;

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
  const key = verifiedPaymentKey(orderId);
  const record = { ...receiptOrder(order), paymentTx } satisfies VerifiedPayment;
  await store.set(key, record, {
    nx: true,
    // Mock chain state expires, so its recovery record must expire too.
    ...(chain.mode === "mock" ? { ex: ORDER_TTL_SECONDS } : {}),
  });
  // A concurrent writer or a retry of SET NX can win. Use the stored record in either case.
  const verified = await store.get<VerifiedPayment>(key);
  if (!verified) throw new Error("verified payment record was not stored");
  return verified;
}

export async function settleOrder(
  deps: SettleDeps,
  { orderId, txHash }: SettleRequest,
): Promise<SettleResponse> {
  const { store } = deps;
  const id = checkedId(orderId);
  const paymentTx = txHash.toLowerCase() as Hex;
  const verified =
    (await store.get<VerifiedPayment>(verifiedPaymentKey(id))) ??
    (await verifyAndStore(deps, id, paymentTx));
  if (verified.paymentTx !== paymentTx) {
    throw new ApiException("TX_NOT_FOUND", "no matching payment in that transaction");
  }

  const lock = `${orderKey(id)}:settle`;
  const token = randomUUID();
  const taken = await store.set(lock, token, { nx: true, ex: LOCK_SECONDS });
  // The Redis client retries, so the write can land and its reply be lost: the retry then says no.
  if (!taken && (await store.get<string>(lock)) !== token) return view(deps, verified, paymentTx);

  try {
    await advance(deps, id);
  } finally {
    // The lock expires by itself, so failing to release it must not replace the outcome.
    await store.releaseLock(lock, token).catch(() => {});
  }
  return view(deps, verified, paymentTx);
}

export type HistoryOrderStatus = { status: OrderStatus | "expired"; receipt?: Receipt };

/** Status for a saved order snapshot, including orders whose 7-day `StoredOrder` has expired. */
export async function historyOrderStatus(
  { chain, store, now }: SettleDeps,
  order: { quote: Pick<Quote, "orderId" | "thbSatang" | "tokenAmount" | "expiry">; thbPerUsdc: string },
): Promise<HistoryOrderStatus> {
  const verified = await store.get<VerifiedPayment>(verifiedPaymentKey(order.quote.orderId));
  const result = await view(
    { chain, store },
    {
      orderId: order.quote.orderId,
      thbSatang: order.quote.thbSatang,
      tokenAmount: order.quote.tokenAmount,
      thbPerUsdc: order.thbPerUsdc,
    },
    verified?.paymentTx,
  );
  if (result.status === "quoted" && now() > Number(order.quote.expiry) + EXPIRY_GRACE_SECONDS) {
    return { status: "expired" };
  }
  return result.status === "quoted"
    ? { status: "quoted" }
    : {
        status: result.status,
        ...(result.receipt ? { receipt: result.receipt } : {}),
      };
}

export async function orderStatus(deps: ReadDeps, orderId: string): Promise<OrderResponse> {
  const id = checkedId(orderId);
  const verified = await deps.store.get<VerifiedPayment>(verifiedPaymentKey(id));
  if (verified) return view(deps, verified, verified.paymentTx);
  return view(deps, receiptOrder(await loadQuote(deps.store, id)));
}
