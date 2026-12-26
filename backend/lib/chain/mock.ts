import { randomUUID } from "node:crypto";

import type { Hex } from "@ethcm/api";
import { keccak256, toHex, zeroAddress, zeroHash } from "viem";

import { ApiException } from "@/lib/errors";
import type { Store } from "@/lib/store";
import { createMemoryStore } from "@/lib/store/memory";
import { unixNow } from "@/lib/time";

import type { ChainBooking, ChainClient, ChainOrder, ExpectedPayment } from "./types";

const TREASURY: Hex = "0x1111111111111111111111111111111111111111";
const BOOKING: Hex = "0x2222222222222222222222222222222222222222";
const REFUND_DELAY = 600;
const ARBITRATION_COST = 810_000_000_000_000n;
const ORDER_TTL_SECONDS = 7 * 24 * 60 * 60;
const BOOKING_TTL_SECONDS = 90 * 24 * 60 * 60;

export type MockChainClient = ChainClient & {
  setBooking(id: Hex, booking: ChainBooking): Promise<void>;
};

// Amounts and ids from the chain are decimal strings here: the store holds JSON.
type PaidRecord = {
  payer: Hex;
  qrCommitment: Hex;
  thbSatang: string;
  tokenAmount: string;
  refundableAt: number;
  txHash: string;
};
type Transition = { token: string; at: number };
type StoredBooking = Omit<ChainBooking, "disputeId"> & { disputeId?: string };

const key = (hex: Hex) => hex.toLowerCase();
const orderKey = (orderId: Hex) => `mockchain:order:${key(orderId)}`;
const processingKey = (orderId: Hex) => `${orderKey(orderId)}:processing`;
const settledKey = (orderId: Hex) => `${orderKey(orderId)}:settled`;
const txKey = (txHash: Hex) => `mockchain:tx:${key(txHash)}`;
const bookingKey = (id: Hex) => `mockchain:booking:${key(id)}`;
const mockTxHash = (...parts: string[]) => keccak256(toHex(parts.join(":")));

function samePayment(a: PaidRecord, b: ExpectedPayment): boolean {
  return (
    key(a.payer) === key(b.payer) &&
    key(a.qrCommitment) === key(b.qrCommitment) &&
    a.thbSatang === b.thbSatang.toString() &&
    a.tokenAmount === b.tokenAmount.toString()
  );
}

function notFound(): never {
  throw new ApiException("TX_NOT_FOUND", "no matching payment in that transaction");
}

function reverted(required: ChainOrder["status"]): never {
  throw new ApiException("CHAIN_ERROR", `reverted: order is not ${required}`);
}

/**
 * `now` returns unix seconds. `store` is where the chain's state lives: mocks given the same one
 * act as one chain. It is only called from inside the methods, never here.
 */
export function createMockChain({
  now = unixNow,
  store: shared,
}: { now?: () => number; store?: () => Store } = {}): MockChainClient {
  const own = createMemoryStore({ now });
  const store = shared ?? (() => own);

  async function readOrder(orderId: Hex): Promise<ChainOrder> {
    const paid = await store().get<PaidRecord>(orderKey(orderId));
    if (!paid) {
      return {
        payer: zeroAddress,
        tokenAmount: 0n,
        refundableAt: 0,
        processingAt: 0,
        status: "none",
      };
    }
    // Keep this order: a settled order was processing first, so reading `settled` before
    // `processing` can never show one without the other.
    const settled = await store().get<Transition>(settledKey(orderId));
    const processing = await store().get<Transition>(processingKey(orderId));
    return {
      payer: paid.payer,
      tokenAmount: BigInt(paid.tokenAmount),
      refundableAt: paid.refundableAt,
      processingAt: processing?.at ?? 0,
      status: settled ? "settled" : processing ? "processing" : "paid",
    };
  }

  // The status is which of these keys exist, so there is no second write to lose. The token names
  // the one winner, also when SET NX landed and still answered false.
  async function transition(orderId: Hex, from: ChainOrder["status"], to: string): Promise<void> {
    if ((await readOrder(orderId)).status !== from) reverted(from);
    const token = randomUUID();
    await store().set(to, { token, at: now() } satisfies Transition, {
      nx: true,
      ex: ORDER_TTL_SECONDS,
    });
    if ((await store().get<Transition>(to))?.token !== token) reverted(from);
  }

  return {
    mode: "mock",
    treasury: {
      chainId: 10,
      contract: TREASURY,

      // There is no wallet in mock mode, so the first sight of an order counts as its payment.
      async verifyPayment(txHash, expected) {
        if (txHash === zeroHash) notFound();
        const { orderId } = expected;
        let paid = await store().get<PaidRecord>(orderKey(orderId));
        if (!paid) {
          // The tx is claimed first, so it can never pay a second order.
          await store().set(txKey(txHash), key(orderId), { nx: true, ex: ORDER_TTL_SECONDS });
          if ((await store().get<string>(txKey(txHash))) !== key(orderId)) notFound();
          await store().set(
            orderKey(orderId),
            {
              payer: expected.payer,
              qrCommitment: expected.qrCommitment,
              thbSatang: expected.thbSatang.toString(),
              tokenAmount: expected.tokenAmount.toString(),
              refundableAt: now() + REFUND_DELAY,
              txHash: key(txHash),
            } satisfies PaidRecord,
            { nx: true, ex: ORDER_TTL_SECONDS },
          );
          paid = await store().get<PaidRecord>(orderKey(orderId));
        }
        if (!paid || paid.txHash !== key(txHash) || !samePayment(paid, expected)) notFound();
      },

      getOrder: readOrder,

      async markProcessing(orderId) {
        await transition(orderId, "paid", processingKey(orderId));
        return mockTxHash("markProcessing", key(orderId));
      },

      async recordSettlement(orderId, transRefHash) {
        await transition(orderId, "processing", settledKey(orderId));
        return mockTxHash("recordSettlement", key(orderId), key(transRefHash));
      },
    },
    booking: {
      chainId: 42161,
      contract: BOOKING,

      async getBooking(id) {
        const stored = await store().get<StoredBooking>(bookingKey(id));
        if (!stored) return { status: "none", txHashes: [] };
        const { disputeId, ...booking } = stored;
        return disputeId === undefined ? booking : { ...booking, disputeId: BigInt(disputeId) };
      },

      // Nothing is offered on the mock, so there are no offer fields to give.
      async getOffer(id) {
        const stored = await store().get<StoredBooking>(bookingKey(id));
        return {
          status: stored?.status ?? "none",
          seller: zeroAddress,
          amount: 0n,
          serviceTime: 0n,
          acceptDeadline: 0n,
          complaintWindow: 0n,
          termsHash: stored?.termsHash ?? zeroHash,
          chainTime: BigInt(now()),
        };
      },

      async arbitrationCost() {
        return ARBITRATION_COST;
      },
    },
    async setBooking(id, { disputeId, ...booking }) {
      await store().set(
        bookingKey(id),
        { ...booking, disputeId: disputeId?.toString() } satisfies StoredBooking,
        { ex: BOOKING_TTL_SECONDS },
      );
    },
  };
}
