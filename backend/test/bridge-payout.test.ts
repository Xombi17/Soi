import { encodeFunctionData, getAddress, pad, type PublicClient } from "viem";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  BRIDGE_TEAM_RECIPIENT,
  ETH_BRIDGE_ABI,
  ETH_BRIDGE_DST_RELAYER,
  ETH_BRIDGE_RELAYER_WITH_REFERRER,
  ETH_BRIDGE_RELAY_INSTRUCTIONS,
  ETH_BRIDGE_SOURCE_RELAYER,
} from "@/lib/bridge";
import { readAuditEvents } from "@/lib/audit";
import { BRIDGE_DAILY_ADDRESS_WEI, readBridgeUsage, reserveBridgeVolume } from "@/lib/bridge-limits";
import { convertBridge, type BridgePayoutDeps } from "@/lib/bridge-payout";
import { createMemoryStore } from "@/lib/store/memory";

const sender = getAddress("0x86c23956e64c9af42df26a83765102da10f0afe1");
const sourceTx = `0x${"22".repeat(32)}` as const;
const amount = 200_000_000_000_000n;
const swapTx = `0x${"33".repeat(32)}` as const;
const payoutTx = `0x${"44".repeat(32)}` as const;
const operator = getAddress("0xf9492b2a471fe73137e5a44431003be47e3ca670");

const input = encodeFunctionData({
  abi: ETH_BRIDGE_ABI,
  functionName: "wrapAndTransferEthWithRelay",
  args: [
    ETH_BRIDGE_SOURCE_RELAYER,
    amount,
    10005,
    pad(BRIDGE_TEAM_RECIPIENT, { size: 32 }),
    0,
    pad(ETH_BRIDGE_DST_RELAYER, { size: 32 }),
    pad(ETH_BRIDGE_DST_RELAYER, { size: 32 }),
    6_980_362_500_000n,
    sender,
    `0x${"ab".repeat(130)}`,
    ETH_BRIDGE_RELAY_INSTRUCTIONS,
    {
      transferTokenFee: 0n,
      nativeTokenFee: 0n,
      payee: "0x0000000000000000000000000000000000000000",
    },
  ],
});

function deps(overrides: { balance?: bigint } = {}) {
  const store = createMemoryStore();
  const getTransaction = vi.fn(async () => ({
    from: sender,
    to: ETH_BRIDGE_RELAYER_WITH_REFERRER,
    input,
    value: 206_999_762_500_000n,
  }));
  const getTransactionReceipt = vi.fn(async () => ({ status: "success" as const }));
  const getBalance = vi.fn(async () => overrides.balance ?? 10n ** 18n);
  const simulateContract = vi.fn(async () => ({ result: 0n }));
  const waitForTransactionReceipt = vi.fn(async () => ({ status: "success" as const, logs: [] }));
  const writeContract = vi.fn()
    .mockResolvedValueOnce(swapTx)
    .mockResolvedValueOnce(payoutTx);

  const client: BridgePayoutDeps = {
    store,
    now: () => 1_000,
    sourceClient: { getTransaction, getTransactionReceipt } as unknown as PublicClient,
    opClient: { getBalance, simulateContract, waitForTransactionReceipt } as unknown as PublicClient,
    wallet: { writeContract } as unknown as BridgePayoutDeps["wallet"],
    account: operator,
    recipient: operator,
    readRate: async () => 1_577_000_000n,
  };
  return { client, store, getTransaction, getBalance, simulateContract, writeContract, waitForTransactionReceipt };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("bridge tUSD payout", () => {
  it("swaps from the operator and transfers tUSD once, then is idempotent", async () => {
    const d = deps();
    const paid = await convertBridge(d.client, sourceTx);
    expect(paid).toEqual({
      status: "paid",
      sourceTx,
      sender,
      ethWei: "200000000000000",
      tusdOut: "315400",
      payoutTxHash: payoutTx,
    });
    expect(d.writeContract).toHaveBeenCalledTimes(2);
    expect(d.simulateContract).toHaveBeenNthCalledWith(1, expect.objectContaining({
      address: "0xA7a1aD526859d81B8C0507a9ef408d0fA6466859",
      functionName: "swap",
      value: amount,
    }));
    expect(d.simulateContract).toHaveBeenNthCalledWith(2, expect.objectContaining({
      address: "0x4c14629dAfF3CBd8968F42c574eDb278986CFB96",
      functionName: "transfer",
      args: [sender, 315_400n],
    }));
    // The wallet client already holds the local key account. Passing an address override would
    // make viem send eth_sendTransaction, which the OP Sepolia RPC rejects.
    expect(d.writeContract.mock.calls[0]![0]).not.toHaveProperty("account");
    expect(d.writeContract.mock.calls[1]![0]).not.toHaveProperty("account");

    const again = await convertBridge(d.client, sourceTx);
    expect(again).toEqual(paid);
    expect(d.getTransaction).toHaveBeenCalledTimes(1);
    expect(d.writeContract).toHaveBeenCalledTimes(2);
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

  it("refuses conversion when the demo daily wallet cap is already used", async () => {
    const d = deps();
    await reserveBridgeVolume(d.store, { address: sender, ethWei: BRIDGE_DAILY_ADDRESS_WEI, now: 1_000 });
    await expect(convertBridge(d.client, sourceTx)).rejects.toMatchObject({ code: "OVER_CAP", status: 400 });
    expect(d.writeContract).not.toHaveBeenCalled();
  });

  it("refuses conversion when the sender is on the demo block list", async () => {
    vi.stubEnv("BLOCKED_ADDRESSES", sender.toLowerCase());
    const d = deps();
    await expect(convertBridge(d.client, sourceTx)).rejects.toMatchObject({
      code: "NOT_ALLOWED", status: 403, message: "This address is on the demo block list",
    });
    expect(d.writeContract).not.toHaveBeenCalled();
    expect(await readAuditEvents(d.store)).toHaveLength(0);
  });

  it("waits for the bridged ETH when the operator balance is too low", async () => {
    const d = deps({ balance: 1n });
    const pending = await convertBridge(d.client, sourceTx);
    expect(pending).toEqual({
      status: "pending",
      sourceTx,
      sender,
      ethWei: "200000000000000",
      reason: "waiting_for_eth",
    });
    expect(d.simulateContract).not.toHaveBeenCalled();
    expect(d.writeContract).not.toHaveBeenCalled();

    const again = await convertBridge(d.client, sourceTx);
    expect(again.reason).toBe("waiting_for_eth");
    expect(d.getTransaction).toHaveBeenCalledTimes(1);
  });
});
