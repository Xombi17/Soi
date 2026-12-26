import type { Hex } from "@ethcm/api";
import { keccak256, toHex, zeroAddress, zeroHash } from "viem";

import { ApiException } from "@/lib/errors";

import type { ChainBooking, ChainClient, ChainOrder, ExpectedPayment } from "./types";

const TREASURY: Hex = "0x1111111111111111111111111111111111111111";
const BOOKING: Hex = "0x2222222222222222222222222222222222222222";
const REFUND_DELAY = 600;
const ARBITRATION_COST = 810_000_000_000_000n;

export type MockChainClient = ChainClient & {
  setBooking(id: Hex, booking: ChainBooking): void;
};

type Paid = { order: ChainOrder; payment: ExpectedPayment; txHash: string };

const key = (hex: Hex) => hex.toLowerCase();
const mockTxHash = (...parts: string[]) => keccak256(toHex(parts.join(":")));
const copyBooking = (b: ChainBooking): ChainBooking => ({ ...b, txHashes: [...b.txHashes] });

function samePayment(a: ExpectedPayment, b: ExpectedPayment): boolean {
  return (
    key(a.payer) === key(b.payer) &&
    key(a.qrCommitment) === key(b.qrCommitment) &&
    a.thbSatang === b.thbSatang &&
    a.tokenAmount === b.tokenAmount
  );
}

function notFound(): never {
  throw new ApiException("TX_NOT_FOUND", "no matching payment in that transaction");
}

/** `now` returns unix seconds. */
export function createMockChain({
  now = () => Math.floor(Date.now() / 1000),
}: { now?: () => number } = {}): MockChainClient {
  const orders = new Map<string, Paid>();
  const usedTxHashes = new Set<string>();
  const bookings = new Map<string, ChainBooking>();

  function requireStatus(orderId: Hex, status: ChainOrder["status"]): ChainOrder {
    const order = orders.get(key(orderId))?.order;
    if (order?.status !== status) {
      throw new ApiException("CHAIN_ERROR", `reverted: order is not ${status}`);
    }
    return order;
  }

  return {
    mode: "mock",
    treasury: {
      chainId: 10,
      contract: TREASURY,

      // There is no wallet in mock mode, so the first sight of an order counts as its payment.
      async verifyPayment(txHash, expected) {
        if (txHash === zeroHash) notFound();
        const known = orders.get(key(expected.orderId));
        if (known) {
          if (known.txHash !== key(txHash) || !samePayment(known.payment, expected)) notFound();
          return;
        }
        if (usedTxHashes.has(key(txHash))) notFound();
        usedTxHashes.add(key(txHash));
        orders.set(key(expected.orderId), {
          order: {
            payer: expected.payer,
            tokenAmount: expected.tokenAmount,
            refundableAt: now() + REFUND_DELAY,
            processingAt: 0,
            status: "paid",
          },
          payment: { ...expected },
          txHash: key(txHash),
        });
      },

      async getOrder(orderId) {
        const known = orders.get(key(orderId));
        if (known) return { ...known.order };
        return {
          payer: zeroAddress,
          tokenAmount: 0n,
          refundableAt: 0,
          processingAt: 0,
          status: "none",
        };
      },

      async markProcessing(orderId) {
        const order = requireStatus(orderId, "paid");
        order.status = "processing";
        order.processingAt = now();
        return mockTxHash("markProcessing", key(orderId));
      },

      async recordSettlement(orderId, transRefHash) {
        const order = requireStatus(orderId, "processing");
        order.status = "settled";
        return mockTxHash("recordSettlement", key(orderId), key(transRefHash));
      },
    },
    booking: {
      chainId: 42161,
      contract: BOOKING,

      async getBooking(id) {
        return copyBooking(bookings.get(key(id)) ?? { status: "none", txHashes: [] });
      },

      async arbitrationCost() {
        return ARBITRATION_COST;
      },
    },
    setBooking(id, booking) {
      bookings.set(key(id), copyBooking(booking));
    },
  };
}
