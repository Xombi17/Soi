import { randomUUID } from "node:crypto";

import type { Hex } from "@ethcm/api";
import {
  createPublicClient,
  createWalletClient,
  decodeFunctionData,
  getAddress,
  http,
  isAddress,
  isAddressEqual,
  pad,
  parseAbi,
  parseEventLogs,
  type Account,
  type Address,
  type PublicClient,
  type TransactionReceipt,
  type Transport,
  type WalletClient,
} from "viem";
import { optimismSepolia, sepolia } from "viem/chains";

import {
  BRIDGE_MAX_ETH_WEI,
  BRIDGE_TEAM_RECIPIENT,
  ETH_BRIDGE_ABI,
  ETH_BRIDGE_DST_RELAYER,
  ETH_BRIDGE_DST_WORMHOLE_CHAIN,
  ETH_BRIDGE_RELAYER_WITH_REFERRER,
  ETH_BRIDGE_SOURCE_RELAYER,
  ETH_TO_TUSD_SWAP,
  TUSD_ADDRESS,
  readTusdPerEth,
} from "@/lib/bridge";
import { recordAuditEvent } from "@/lib/audit";
import { reserveBridgeVolume } from "@/lib/bridge-limits";
import { keyAccount, required } from "@/lib/chain/settings";
import { ApiException } from "@/lib/errors";
import { assertAddressAllowed } from "@/lib/screening";
import type { Store } from "@/lib/store";
import { secureEnvUrl } from "@/lib/url";
import { unixNow } from "@/lib/time";

const DEFAULT_ETHEREUM_SEPOLIA_RPC_URL = "https://ethereum-sepolia-rpc.publicnode.com";
const DEFAULT_BRIDGE_RPC_URL = "https://sepolia.optimism.io";
const GAS_RESERVE_WEI = 300_000_000_000_000n; // 0.0003 ETH left in the operator for gas
const REQUEST_PREFIX = "bridge:request:";
const PAYOUT_LOCK = "bridge:payout:lock";
const PAYOUT_LOCK_SECONDS = 60;
const TX_TIMEOUT_MS = 30_000;

const SWAP_ABI = parseAbi([
  "function swap() payable returns (uint256)",
  "event EthSwapped(address indexed payer, uint256 ethIn, uint256 tusdOut, uint256 rate)",
]);
const TUSD_ERC20_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function transfer(address to, uint256 amount) returns (bool)",
]);

export type BridgePayoutRecord = {
  sourceTx: Hex;
  uid?: string;
  sender: Address;
  ethWei: string;
  status: "pending" | "paid";
  swapTxHash?: Hex;
  tusdOut?: string;
  payoutTxHash?: Hex;
  createdAt: number;
  updatedAt: number;
};

export type BridgePayoutResult = {
  status: "pending" | "paid";
  sourceTx: Hex;
  sender: Address;
  ethWei: string;
  tusdOut?: string;
  payoutTxHash?: Hex;
  reason?: "waiting_for_eth" | "payout_in_progress";
};

// The two chains have different block/transaction types, so keep the dependency clients loose.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyPublicClient = PublicClient<any, any>;

export type BridgePayoutDeps = {
  store: Store;
  now: () => number;
  sourceClient: AnyPublicClient;
  opClient: AnyPublicClient;
  /** Bound to a local signing account; writeContract must not override it with an address. */
  wallet: WalletClient<Transport, typeof optimismSepolia, Account>;
  account: Address;
  /** Bridge destination checked on the source chain; the payout account itself. */
  recipient: Address;
  readRate: () => Promise<bigint>;
};

export type SourceBridgeTx = {
  from: Address;
  to: Address | null;
  input: Hex;
  value: bigint;
};

export type VerifiedBridgeTx = {
  sourceTx: Hex;
  sender: Address;
  ethWei: bigint;
};

const requestKey = (hash: Hex) => `${REQUEST_PREFIX}${hash.toLowerCase()}`;

function result(record: BridgePayoutRecord, reason?: BridgePayoutResult["reason"]): BridgePayoutResult {
  return {
    status: record.status,
    sourceTx: record.sourceTx,
    sender: record.sender,
    ethWei: record.ethWei,
    ...(record.tusdOut ? { tusdOut: record.tusdOut } : {}),
    ...(record.payoutTxHash ? { payoutTxHash: record.payoutTxHash } : {}),
    ...(reason ? { reason } : {}),
  };
}

/** Verifies the source-chain call before any tUSD is issued. Pure; used by the payout worker and tests. */
export function verifySourceBridgeTx(
  txHash: Hex,
  tx: SourceBridgeTx,
  receiptStatus: "success" | "reverted",
  expectedRecipient: Address = BRIDGE_TEAM_RECIPIENT,
): VerifiedBridgeTx {
  if (receiptStatus !== "success") {
    throw new ApiException("NOT_ALLOWED", "the bridge transaction failed", 400);
  }
  if (!tx.to || !isAddressEqual(tx.to, ETH_BRIDGE_RELAYER_WITH_REFERRER)) {
    throw new ApiException("NOT_ALLOWED", "not a Wormhole bridge transaction", 400);
  }
  if (!isAddress(tx.from)) throw new ApiException("NOT_ALLOWED", "invalid bridge sender", 400);

  let decoded: ReturnType<typeof decodeFunctionData<typeof ETH_BRIDGE_ABI>>;
  try {
    decoded = decodeFunctionData({ abi: ETH_BRIDGE_ABI, data: tx.input });
  } catch {
    throw new ApiException("NOT_ALLOWED", "not a Wormhole bridge transaction", 400);
  }
  if (decoded.functionName !== "wrapAndTransferEthWithRelay") {
    throw new ApiException("NOT_ALLOWED", "not a Wormhole bridge transaction", 400);
  }

  const [
    tokenBridgeRelayer,
    amount,
    targetChain,
    targetRecipient,
    ,
    dstTransferRecipient,
    dstExecutionAddress,
  ] = decoded.args;
  const expectedRecipientPadded = pad(expectedRecipient, { size: 32 }).toLowerCase();
  const legacyRecipientPadded = pad(BRIDGE_TEAM_RECIPIENT, { size: 32 }).toLowerCase();
  const expectedDst = pad(ETH_BRIDGE_DST_RELAYER, { size: 32 });
  const target = targetRecipient.toLowerCase();

  if (
    !isAddressEqual(tokenBridgeRelayer, ETH_BRIDGE_SOURCE_RELAYER) ||
    targetChain !== ETH_BRIDGE_DST_WORMHOLE_CHAIN ||
    (target !== expectedRecipientPadded && target !== legacyRecipientPadded) ||
    dstTransferRecipient.toLowerCase() !== expectedDst.toLowerCase() ||
    dstExecutionAddress.toLowerCase() !== expectedDst.toLowerCase()
  ) {
    throw new ApiException("NOT_ALLOWED", "the bridge transaction is not for our wallet", 400);
  }
  if (amount <= 0n || amount > BRIDGE_MAX_ETH_WEI || tx.value < amount) {
    throw new ApiException("NOT_ALLOWED", "the bridge amount is invalid", 400);
  }

  return { sourceTx: txHash.toLowerCase() as Hex, sender: getAddress(tx.from), ethWei: amount };
}

async function fetchVerifiedSourceTx(deps: BridgePayoutDeps, txHash: Hex): Promise<VerifiedBridgeTx> {
  let tx: Awaited<ReturnType<AnyPublicClient["getTransaction"]>>;
  let receipt: TransactionReceipt;
  try {
    [tx, receipt] = await Promise.all([
      deps.sourceClient.getTransaction({ hash: txHash }),
      deps.sourceClient.getTransactionReceipt({ hash: txHash }),
    ]);
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "TransactionNotFoundError" || name === "TransactionReceiptNotFoundError") {
      throw new ApiException("TX_NOT_FOUND", "bridge transaction not found");
    }
    throw new ApiException("CHAIN_ERROR", "could not read the bridge transaction", 502, { cause: error });
  }
  if (!tx || !receipt) throw new ApiException("TX_NOT_FOUND", "bridge transaction not found");
  return verifySourceBridgeTx(txHash, { from: tx.from, to: tx.to, input: tx.input, value: tx.value }, receipt.status, deps.recipient);
}

async function receiptFor(client: AnyPublicClient, hash: Hex): Promise<TransactionReceipt | null> {
  try {
    return await client.waitForTransactionReceipt({ hash, timeout: TX_TIMEOUT_MS });
  } catch {
    return null;
  }
}

function swapOutput(receipt: TransactionReceipt): bigint {
  const events = parseEventLogs({ abi: SWAP_ABI, eventName: "EthSwapped", logs: receipt.logs });
  return events[0]?.args.tusdOut ?? 0n;
}

async function recordPayoutAudit(deps: BridgePayoutDeps, record: BridgePayoutRecord): Promise<void> {
  await recordAuditEvent(deps.store, {
    action: "payout",
    status: "paid",
    ...(record.uid ? { uid: record.uid } : {}),
    address: record.sender,
    amount: record.ethWei,
    asset: "ETH",
    sourceTxHash: record.sourceTx,
    ...(record.payoutTxHash ? { payoutTxHash: record.payoutTxHash } : {}),
    ...(record.tusdOut ? { note: `tUSD ${record.tusdOut}` } : {}),
  });
}

async function advanceBridgePayout(
  deps: BridgePayoutDeps,
  key: string,
  record: BridgePayoutRecord,
): Promise<BridgePayoutResult> {
  let next = { ...record };
  const ethWei = BigInt(next.ethWei);

  try {
    // A previous request may have sent one of the two transactions before timing out.
    if (next.payoutTxHash) {
      const paid = await receiptFor(deps.opClient, next.payoutTxHash);
      if (!paid) return result(next, "payout_in_progress");
      if (paid.status === "success") {
        next = { ...next, status: "paid", updatedAt: deps.now() };
        await deps.store.set(key, next);
        await recordPayoutAudit(deps, next);
        return result(next);
      }
      next = { ...next, payoutTxHash: undefined, updatedAt: deps.now() };
      await deps.store.set(key, next);
    }

    if (next.swapTxHash) {
      const swapped = await receiptFor(deps.opClient, next.swapTxHash);
      if (!swapped) return result(next, "payout_in_progress");
      if (swapped.status !== "success") {
        next = { ...next, swapTxHash: undefined, tusdOut: undefined, updatedAt: deps.now() };
        await deps.store.set(key, next);
        throw new ApiException("CHAIN_ERROR", "the ETH to tUSD swap reverted", 502);
      }
      const minted = swapOutput(swapped);
      if (minted > 0n && minted.toString() !== next.tusdOut) {
        next = { ...next, tusdOut: minted.toString(), updatedAt: deps.now() };
        await deps.store.set(key, next);
      }
    } else {
      const balance = await deps.opClient.getBalance({ address: deps.account });
      if (balance < ethWei + GAS_RESERVE_WEI) return result(next, "waiting_for_eth");

      const rate = await deps.readRate();
      const expectedOut = (ethWei * rate) / 10n ** 18n;
      if (expectedOut === 0n) throw new ApiException("NOT_ALLOWED", "amount is too small to convert to tUSD", 400);

      await deps.opClient.simulateContract({
        account: deps.account,
        address: ETH_TO_TUSD_SWAP,
        abi: SWAP_ABI,
        functionName: "swap",
        value: ethWei,
      });
      // Do not pass `account: deps.account` here: an address override makes viem send
      // eth_sendTransaction instead of signing locally with the wallet client's key account,
      // and the OP Sepolia RPC rejects eth_sendTransaction.
      const sent = await deps.wallet.writeContract({
        chain: optimismSepolia,
        address: ETH_TO_TUSD_SWAP,
        abi: SWAP_ABI,
        functionName: "swap",
        value: ethWei,
      });
      next = { ...next, swapTxHash: sent, tusdOut: expectedOut.toString(), updatedAt: deps.now() };
      await deps.store.set(key, next);

      const swapped = await receiptFor(deps.opClient, sent);
      if (!swapped) return result(next, "payout_in_progress");
      if (swapped.status !== "success") {
        next = { ...next, swapTxHash: undefined, tusdOut: undefined, updatedAt: deps.now() };
        await deps.store.set(key, next);
        throw new ApiException("CHAIN_ERROR", "the ETH to tUSD swap reverted", 502);
      }
      const minted = swapOutput(swapped);
      if (minted > 0n) {
        next = { ...next, tusdOut: minted.toString(), updatedAt: deps.now() };
        await deps.store.set(key, next);
      }
    }

    const tusdOut = next.tusdOut ? BigInt(next.tusdOut) : 0n;
    if (tusdOut <= 0n) throw new ApiException("CHAIN_ERROR", "missing tUSD amount", 502);

    await deps.opClient.simulateContract({
      account: deps.account,
      address: TUSD_ADDRESS,
      abi: TUSD_ERC20_ABI,
      functionName: "transfer",
      args: [next.sender, tusdOut],
    });
    const payout = await deps.wallet.writeContract({
      chain: optimismSepolia,
      address: TUSD_ADDRESS,
      abi: TUSD_ERC20_ABI,
      functionName: "transfer",
      args: [next.sender, tusdOut],
    });
    next = { ...next, payoutTxHash: payout, updatedAt: deps.now() };
    await deps.store.set(key, next);

    const paid = await receiptFor(deps.opClient, payout);
    if (!paid) return result(next, "payout_in_progress");
    if (paid.status !== "success") {
      next = { ...next, payoutTxHash: undefined, updatedAt: deps.now() };
      await deps.store.set(key, next);
      throw new ApiException("CHAIN_ERROR", "the tUSD transfer reverted", 502);
    }
    next = { ...next, status: "paid", updatedAt: deps.now() };
    await deps.store.set(key, next);
    await recordPayoutAudit(deps, next);
    return result(next);
  } catch (error) {
    if (error instanceof ApiException) throw error;
    throw new ApiException("CHAIN_ERROR", "could not credit tUSD", 502, { cause: error });
  }
}

/**
 * Idempotently credits tUSD for a verified Sepolia bridge transaction. The operator fronts the
 * ETH-to-tUSD swap when it has enough balance; otherwise the request stays pending until the
 * bridged ETH arrives in the team wallet.
 */
export async function convertBridge(
  deps: BridgePayoutDeps,
  txHash: Hex,
  opts: { uid?: string } = {},
): Promise<BridgePayoutResult> {
  const hash = txHash.toLowerCase() as Hex;
  const key = requestKey(hash);
  let record = await deps.store.get<BridgePayoutRecord>(key);
  if (record?.status === "paid") return result(record);
  if (record) assertAddressAllowed(record.sender);

  if (!record) {
    const verified = await fetchVerifiedSourceTx(deps, hash);
    assertAddressAllowed(verified.sender);
    // Count the verified source transaction toward the daily caps before creating the request.
    await reserveBridgeVolume(deps.store, {
      uid: opts.uid,
      address: verified.sender,
      ethWei: verified.ethWei,
      now: deps.now(),
    });
    const fresh: BridgePayoutRecord = {
      sourceTx: hash,
      ...(opts.uid ? { uid: opts.uid } : {}),
      sender: verified.sender,
      ethWei: verified.ethWei.toString(),
      status: "pending",
      createdAt: deps.now(),
      updatedAt: deps.now(),
    };
    const stored = await deps.store.set(key, fresh, { nx: true });
    record = stored ? fresh : await deps.store.get<BridgePayoutRecord>(key);
    if (!record) throw new ApiException("CHAIN_ERROR", "could not save the bridge request");
    if (stored) {
      await recordAuditEvent(deps.store, {
        action: "bridge_convert",
        status: "pending",
        ...(opts.uid ? { uid: opts.uid } : {}),
        address: verified.sender,
        amount: verified.ethWei.toString(),
        asset: "ETH",
        sourceTxHash: hash,
      });
    }
    if (record.status === "paid") return result(record);
  }

  const token = randomUUID();
  const locked = await deps.store.set(PAYOUT_LOCK, token, { nx: true, ex: PAYOUT_LOCK_SECONDS });
  if (!locked && (await deps.store.get<string>(PAYOUT_LOCK)) !== token) {
    return result(record, "payout_in_progress");
  }

  try {
    record = await deps.store.get<BridgePayoutRecord>(key);
    if (!record) throw new ApiException("CHAIN_ERROR", "the bridge request disappeared");
    if (record.status === "paid") return result(record);
    return await advanceBridgePayout(deps, key, record);
  } finally {
    await deps.store.releaseLock(PAYOUT_LOCK, token).catch(() => {});
  }
}

/** Builds the live bridge payout clients. Uses the same OPERATOR_KEY as Quick Pay. */
export function createBridgePayoutDeps(store: Store): BridgePayoutDeps {
  const account = keyAccount(required("OPERATOR_KEY"));
  if (!account) throw new Error("OPERATOR_KEY is not a valid private key");

  const opRpcUrl = secureEnvUrl("BRIDGE_RPC_URL", DEFAULT_BRIDGE_RPC_URL);
  const sourceRpcUrl = secureEnvUrl("ETHEREUM_SEPOLIA_RPC_URL", DEFAULT_ETHEREUM_SEPOLIA_RPC_URL);
  const sourceTransport = http(sourceRpcUrl, { timeout: 8_000, retryCount: 0 });
  const opTransport = http(opRpcUrl, { timeout: 10_000, retryCount: 0 });
  const sourceClient = createPublicClient({ chain: sepolia, transport: sourceTransport });
  const opClient = createPublicClient({ chain: optimismSepolia, transport: opTransport });
  const wallet = createWalletClient({ account, chain: optimismSepolia, transport: opTransport });

  return {
    store,
    now: unixNow,
    sourceClient,
    opClient,
    wallet,
    account: account.address,
    recipient: account.address,
    readRate: () => readTusdPerEth(opRpcUrl),
  };
}
