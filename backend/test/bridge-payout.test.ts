import { encodeFunctionData, getAddress, pad, type PublicClient } from "viem";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ETH_BRIDGE_ABI,
  ETH_BRIDGE_DST_RELAYER,
  ETH_BRIDGE_RELAYER_WITH_REFERRER,
  ETH_BRIDGE_RELAY_INSTRUCTIONS,
  ETH_BRIDGE_SOURCE_RELAYER,
  ETH_TO_TUSD_SWAP,
  TUSD_ADDRESS,
  bridgeQuoteKey,
  buildEthBridgeQuote,
} from "@/lib/bridge";
import { readAuditEvents } from "@/lib/audit";
import { BRIDGE_DAILY_ADDRESS_WEI, readBridgeUsage, reserveBridgeVolume } from "@/lib/bridge-limits";
import { convertBridge, listBridgeHistory, processPendingBridges, type BridgePayoutDeps } from "@/lib/bridge-payout";
import { createMemoryStore } from "@/lib/store/memory";

const sender = getAddress("0x86c23956e64c9af42df26a83765102da10f0afe1");
const sourceTx = `0x${"22".repeat(32)}` as const;
const amount = 200_000_000_000_000n;
const messageFee = 19_400_000_000n;
const executionFee = 6_980_362_500_000n;
const totalValue = 206_999_762_500_000n;
const signedQuote = `0x${"ab".repeat(130)}` as const;
const swapTx = `0x${"33".repeat(32)}` as const;
const payoutTx = `0x${"44".repeat(32)}` as const;
const swapRaw = `0x${"aa".repeat(40)}` as const;
const payoutRaw = `0x${"bb".repeat(40)}` as const;
const operator = getAddress("0xf9492b2a471fe73137e5a44431003be47e3ca670");

const input = encodeFunctionData({
  abi: ETH_BRIDGE_ABI,
  functionName: "wrapAndTransferEthWithRelay",
  args: [
    ETH_BRIDGE_SOURCE_RELAYER,
    amount,
    10005,
    pad(operator, { size: 32 }),
    0,
    pad(ETH_BRIDGE_DST_RELAYER, { size: 32 }),
    pad(ETH_BRIDGE_DST_RELAYER, { size: 32 }),
    executionFee,
    sender,
    signedQuote,
    ETH_BRIDGE_RELAY_INSTRUCTIONS,
    {
      transferTokenFee: 0n,
      nativeTokenFee: 0n,
      payee: "0x0000000000000000000000000000000000000000",
    },
  ],
});

function quote() {
  return buildEthBridgeQuote(amount, messageFee, { signedQuote, estimatedCost: executionFee.toString() }, operator);
}

async function deps(overrides: { balance?: bigint; store?: ReturnType<typeof createMemoryStore>; quote?: boolean } = {}) {
  const store = overrides.store ?? createMemoryStore();
  if (overrides.quote !== false) await store.set(bridgeQuoteKey(quote()), quote());
  const getTransaction = vi.fn(async () => ({
    from: sender,
    to: ETH_BRIDGE_RELAYER_WITH_REFERRER,
    input,
    value: totalValue,
  }));
  const sourceReceipt = vi.fn(async () => ({ status: "success" as const }));
  const getTransactionReceipt = vi.fn(async () => { throw new Error("transaction receipt not found"); });
  const getBalance = vi.fn(async () => overrides.balance ?? 10n ** 18n);
  const simulateContract = vi.fn(async () => ({ result: 0n }));
  const waitForTransactionReceipt = vi.fn(async () => ({ status: "success" as const, logs: [] }));
  const prepareSwap = vi.fn(async () => ({ hash: swapTx, raw: swapRaw, nonce: 1 }));
  const prepareTransfer = vi.fn(async () => ({ hash: payoutTx, raw: payoutRaw, nonce: 2 }));
  const broadcast = vi.fn(async (_raw: `0x${string}`) => {});

  const client: BridgePayoutDeps = {
    store,
    now: () => 1_000,
    sourceClient: { getTransaction, getTransactionReceipt: sourceReceipt } as unknown as PublicClient,
    opClient: { getBalance, simulateContract, getTransactionReceipt, waitForTransactionReceipt } as unknown as PublicClient,
    wallet: { prepareSwap, prepareTransfer, broadcast },
    account: operator,
    recipient: operator,
    readRate: async () => 1_577_000_000n,
  };
  return {
    client, store, getTransaction, getBalance, simulateContract, prepareSwap, prepareTransfer, broadcast,
    waitForTransactionReceipt,
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("bridge tUSD payout", () => {
  it("swaps from the operator and transfers tUSD once, then is idempotent", async () => {
    const d = await deps();
    const paid = await convertBridge(d.client, sourceTx);
    expect(paid).toEqual({
      status: "paid",
      sourceTx,
      sender,
      ethWei: "200000000000000",
      tusdOut: "315400",
      payoutTxHash: payoutTx,
    });
    expect(d.prepareSwap).toHaveBeenCalledTimes(1);
    expect(d.prepareTransfer).toHaveBeenCalledTimes(1);
    expect(d.broadcast.mock.calls.map(([raw]) => raw)).toEqual([swapRaw, payoutRaw]);
    expect(d.simulateContract).toHaveBeenNthCalledWith(1, expect.objectContaining({
      address: ETH_TO_TUSD_SWAP,
      functionName: "swap",
      value: amount,
    }));
    expect(d.simulateContract).toHaveBeenNthCalledWith(2, expect.objectContaining({
      address: TUSD_ADDRESS,
      functionName: "transfer",
      args: [sender, 315_400n],
    }));

    const again = await convertBridge(d.client, sourceTx);
    expect(again).toEqual(paid);
    expect(d.getTransaction).toHaveBeenCalledTimes(1);
    expect(d.prepareSwap).toHaveBeenCalledTimes(1);
    expect(d.prepareTransfer).toHaveBeenCalledTimes(1);
    // Retrying a paid request does not count the bridge volume or audit events twice.
    expect(await readBridgeUsage(d.store, { address: sender, now: 1_000 })).toEqual({
      accountWei: 0n, addressWei: amount, globalWei: amount,
    });
    const events = await readAuditEvents(d.store);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      action: "payout", status: "paid", address: sender, amount: amount.toString(),
      asset: "ETH", sourceTxHash: sourceTx, payoutTxHash: payoutTx, note: "tUSD 315400",
    });
    expect(events[1]).toMatchObject({
      action: "bridge_convert", status: "pending", address: sender, amount: amount.toString(),
      asset: "ETH", sourceTxHash: sourceTx,
    });
  });

  it("refuses a source transaction that does not match an issued quote", async () => {
    const d = await deps({ quote: false });
    await expect(convertBridge(d.client, sourceTx)).rejects.toMatchObject({
      code: "NOT_ALLOWED", status: 400, message: "the bridge transaction does not match an issued quote",
    });
    expect(d.prepareSwap).not.toHaveBeenCalled();
    expect(await readBridgeUsage(d.store, { address: sender, now: 1_000 })).toEqual({
      accountWei: 0n, addressWei: 0n, globalWei: 0n,
    });
  });

  it("rebroadcasts a persisted swap instead of signing a second one after a timeout", async () => {
    const d = await deps();
    d.waitForTransactionReceipt.mockRejectedValueOnce(new Error("timed out"));
    const first = await convertBridge(d.client, sourceTx);
    expect(first).toMatchObject({ status: "pending", reason: "payout_in_progress" });
    expect(d.prepareSwap).toHaveBeenCalledTimes(1);
    expect(d.prepareTransfer).not.toHaveBeenCalled();
    const stored = await d.store.get<{ swapRaw?: string; swapTxHash?: string }>(`bridge:request:${sourceTx}`);
    expect(stored).toMatchObject({ swapRaw, swapTxHash: swapTx });

    const again = await convertBridge(d.client, sourceTx);
    expect(again.status).toBe("paid");
    expect(d.prepareSwap).toHaveBeenCalledTimes(1);
    expect(d.broadcast.mock.calls.filter(([raw]) => raw === swapRaw)).toHaveLength(2);
  });

  it("drops a transaction the node rejected for its nonce and signs afresh", async () => {
    const d = await deps();
    d.broadcast.mockRejectedValueOnce(new Error("nonce too low"));
    const first = await convertBridge(d.client, sourceTx);
    expect(first).toMatchObject({ status: "pending", reason: "payout_in_progress" });
    const stored = await d.store.get<{ swapRaw?: string; swapTxHash?: string }>(`bridge:request:${sourceTx}`);
    expect(stored?.swapRaw).toBeUndefined();
    expect(stored?.swapTxHash).toBeUndefined();

    const again = await convertBridge(d.client, sourceTx);
    expect(again.status).toBe("paid");
    expect(d.prepareSwap).toHaveBeenCalledTimes(2);
  });

  it("lists a wallet's bridge history without exposing the account uid", async () => {
    const d = await deps();
    await convertBridge(d.client, sourceTx, { uid: "uid-secret" });
    const items = await listBridgeHistory(d.store, sender);
    expect(items).toEqual([{
      sourceTx,
      sender,
      ethWei: amount.toString(),
      status: "paid",
      swapTxHash: swapTx,
      tusdOut: "315400",
      payoutTxHash: payoutTx,
      createdAt: 1_000,
      updatedAt: 1_000,
    }]);
    expect(JSON.stringify(items)).not.toContain("uid-secret");
  });

  it("lets the worker finish a pending request without a browser or source-chain read", async () => {
    const store = createMemoryStore();
    const first = await deps({ store, balance: 1n });
    expect((await convertBridge(first.client, sourceTx)).reason).toBe("waiting_for_eth");

    const worker = await deps({ store });
    const summary = await processPendingBridges(worker.client);
    expect(summary).toEqual({ checked: 1, paid: 1, pending: 0, errors: 0 });
    expect(worker.getTransaction).not.toHaveBeenCalled();
    expect((await convertBridge(first.client, sourceTx)).status).toBe("paid");
  });

  it("refuses conversion when the demo daily wallet cap is already used", async () => {
    const d = await deps();
    await reserveBridgeVolume(d.store, { address: sender, ethWei: BRIDGE_DAILY_ADDRESS_WEI, now: 1_000 });
    await expect(convertBridge(d.client, sourceTx)).rejects.toMatchObject({ code: "OVER_CAP", status: 400 });
    expect(d.prepareSwap).not.toHaveBeenCalled();
  });

  it("refuses conversion when the sender is on the demo block list", async () => {
    vi.stubEnv("BLOCKED_ADDRESSES", sender.toLowerCase());
    const d = await deps();
    await expect(convertBridge(d.client, sourceTx)).rejects.toMatchObject({
      code: "NOT_ALLOWED", status: 403, message: "This address is on the demo block list",
    });
    expect(d.prepareSwap).not.toHaveBeenCalled();
    expect(await readAuditEvents(d.store)).toHaveLength(0);
  });

  it("waits for the bridged ETH when the operator balance is too low", async () => {
    const d = await deps({ balance: 1n });
    const pending = await convertBridge(d.client, sourceTx);
    expect(pending).toEqual({
      status: "pending",
      sourceTx,
      sender,
      ethWei: "200000000000000",
      reason: "waiting_for_eth",
    });
    expect(d.simulateContract).not.toHaveBeenCalled();
    expect(d.prepareSwap).not.toHaveBeenCalled();

    const again = await convertBridge(d.client, sourceTx);
    expect(again.reason).toBe("waiting_for_eth");
    expect(d.getTransaction).toHaveBeenCalledTimes(1);
  });
});
