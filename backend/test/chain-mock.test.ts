import type { Hex } from "@ethcm/api";
import { zeroHash } from "viem";
import { beforeEach, describe, expect, it } from "vitest";

import { createMockChain, type MockChainClient } from "@/lib/chain/mock";
import type { ExpectedPayment } from "@/lib/chain/types";

const word = (digit: string): Hex => `0x${digit.repeat(64)}`;

const NOW = 1_000_000;
const txHash = word("a");
const refHash = word("b");
const payment: ExpectedPayment = {
  orderId: word("1"),
  payer: `0x${"c".repeat(40)}`,
  qrCommitment: word("d"),
  thbSatang: 12050n,
  tokenAmount: 3_400_000n,
};

const rejects = (promise: Promise<unknown>, code: string) =>
  expect(promise).rejects.toMatchObject({ code });

describe("mock chain", () => {
  let chain: MockChainClient;
  let time: number;

  beforeEach(() => {
    time = NOW;
    chain = createMockChain({ now: () => time });
  });

  const status = async () => (await chain.treasury.getOrder(payment.orderId)).status;

  it("goes none -> paid -> processing -> settled", async () => {
    expect(await status()).toBe("none");

    await chain.treasury.verifyPayment(txHash, payment);
    expect(await chain.treasury.getOrder(payment.orderId)).toEqual({
      payer: payment.payer,
      tokenAmount: payment.tokenAmount,
      refundableAt: NOW + 600,
      processingAt: 0,
      status: "paid",
    });

    time = NOW + 5;
    const marked = await chain.treasury.markProcessing(payment.orderId);
    expect(await chain.treasury.getOrder(payment.orderId)).toMatchObject({
      status: "processing",
      processingAt: NOW + 5,
    });

    const settled = await chain.treasury.recordSettlement(payment.orderId, refHash);
    expect(await status()).toBe("settled");
    expect(marked).toMatch(/^0x[0-9a-f]{64}$/);
    expect(settled).toMatch(/^0x[0-9a-f]{64}$/);
    expect(settled).not.toBe(marked);
  });

  it("returns the same tx hashes on every run", async () => {
    const run = async () => {
      const { treasury } = createMockChain();
      await treasury.verifyPayment(txHash, payment);
      return [
        await treasury.markProcessing(payment.orderId),
        await treasury.recordSettlement(payment.orderId, refHash),
      ];
    };
    expect(await run()).toEqual(await run());
  });

  it("refuses to process an unpaid order", async () => {
    await rejects(chain.treasury.markProcessing(payment.orderId), "CHAIN_ERROR");
  });

  it("refuses to settle before processing", async () => {
    await chain.treasury.verifyPayment(txHash, payment);
    await rejects(chain.treasury.recordSettlement(payment.orderId, refHash), "CHAIN_ERROR");
    expect(await status()).toBe("paid");
  });

  it("settles an order once", async () => {
    await chain.treasury.verifyPayment(txHash, payment);
    await chain.treasury.markProcessing(payment.orderId);

    const results = await Promise.allSettled([
      chain.treasury.recordSettlement(payment.orderId, refHash),
      chain.treasury.recordSettlement(payment.orderId, refHash),
    ]);

    expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    await rejects(chain.treasury.markProcessing(payment.orderId), "CHAIN_ERROR");
    expect(await status()).toBe("settled");
  });

  it("never accepts the zero hash", async () => {
    await rejects(chain.treasury.verifyPayment(zeroHash, payment), "TX_NOT_FOUND");
    expect(await status()).toBe("none");

    await chain.treasury.verifyPayment(txHash, payment);
    await rejects(chain.treasury.verifyPayment(zeroHash, payment), "TX_NOT_FOUND");
  });

  it("accepts a repeat of the same payment, also after it has moved on", async () => {
    await chain.treasury.verifyPayment(txHash, payment);
    await chain.treasury.markProcessing(payment.orderId);
    await expect(chain.treasury.verifyPayment(txHash, payment)).resolves.toBeUndefined();
    expect(await status()).toBe("processing");
  });

  it.each([
    ["tx hash", word("e"), payment],
    ["token amount", txHash, { ...payment, tokenAmount: 1n }],
    ["THB amount", txHash, { ...payment, thbSatang: 1n }],
    ["payer", txHash, { ...payment, payer: `0x${"f".repeat(40)}` as Hex }],
    ["QR commitment", txHash, { ...payment, qrCommitment: word("f") }],
  ])("rejects a repeat with a different %s", async (_name, hash, expected) => {
    await chain.treasury.verifyPayment(txHash, payment);
    await rejects(chain.treasury.verifyPayment(hash, expected), "TX_NOT_FOUND");
  });

  it("does not let one transaction pay two orders", async () => {
    await chain.treasury.verifyPayment(txHash, payment);
    const other = { ...payment, orderId: word("2") };
    await rejects(chain.treasury.verifyPayment(txHash, other), "TX_NOT_FOUND");
    expect((await chain.treasury.getOrder(other.orderId)).status).toBe("none");
  });

  it("is not changed by editing a returned order", async () => {
    await chain.treasury.verifyPayment(txHash, payment);
    const order = await chain.treasury.getOrder(payment.orderId);
    order.status = "settled";
    order.tokenAmount = 0n;
    expect(await chain.treasury.getOrder(payment.orderId)).toMatchObject({
      status: "paid",
      tokenAmount: payment.tokenAmount,
    });
  });

  it("is not changed by editing a booking passed in or returned", async () => {
    const id = word("3");
    const input = { status: "disputed" as const, disputeId: 7n, txHashes: [txHash] };
    await chain.setBooking(id, input);
    input.txHashes.push(refHash);

    const booking = await chain.booking.getBooking(id);
    booking.status = "released";
    booking.txHashes.push(refHash);

    expect(await chain.booking.getBooking(id)).toEqual({
      status: "disputed",
      disputeId: 7n,
      txHashes: [txHash],
    });
  });

  it("reports an unknown booking and the arbitration cost", async () => {
    expect(await chain.booking.getBooking(word("4"))).toEqual({ status: "none", txHashes: [] });
    expect(await chain.booking.arbitrationCost("0x")).toBe(810_000_000_000_000n);
    expect(chain.treasury.chainId).toBe(10);
    expect(chain.booking.chainId).toBe(42161);
  });
});
