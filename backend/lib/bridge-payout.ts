import { randomUUID } from "node:crypto";

import {
  createPublicClient,
  createWalletClient,
  decodeFunctionData,
  encodeFunctionData,
  getAddress,
  http,
  isAddress,
  isAddressEqual,
  keccak256,
  pad,
  parseAbi,
  parseEventLogs,
  zeroAddress,
  type Address,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
} from "viem";
import { optimismSepolia, sepolia } from "viem/chains";

import {
  BRIDGE_MAX_ETH_WEI,
  BRIDGE_TEAM_RECIPIENT,
  ETH_BRIDGE_ABI,
  ETH_BRIDGE_DST_RELAYER,
  ETH_BRIDGE_DST_WORMHOLE_CHAIN,
  ETH_BRIDGE_RELAY_INSTRUCTIONS,
  ETH_BRIDGE_RELAYER_WITH_REFERRER,
  ETH_BRIDGE_SOURCE_RELAYER,
  ETH_TO_TUSD_SWAP,
  TUSD_ADDRESS,
  bridgeQuoteKey,
  readTusdPerEth,
  type EthBridgeQuote,
} from "@/lib/bridge";
import { recordAuditEvent } from "@/lib/audit";
import { reserveBridgeVolume } from "@/lib/bridge-limits";
import { keyAccount, required } from "@/lib/chain/settings";
import { ApiException, describeError } from "@/lib/errors";
import { assertAddressAllowed } from "@/lib/screening";
import type { Store } from "@/lib/store";
import { secureEnvUrl } from "@/lib/url";
import { unixNow } from "@/lib/time";

const DEFAULT_ETHEREUM_SEPOLIA_RPC_URL = "https://ethereum-sepolia-rpc.publicnode.com";
const DEFAULT_BRIDGE_RPC_URL = "https://sepolia.optimism.io";
const GAS_RESERVE_WEI = 300_000_000_000_000n; // 0.0003 ETH left in the operator for gas
const REQUEST_PREFIX = "bridge:request:";
const PENDING_KEY = "bridge:pending";
const PENDING_MAX = 1_000;
const HISTORY_PREFIX = "bridge:history:";
const HISTORY_MAX = 50;
const PAYOUT_LOCK = "bridge:payout:lock";
// Longer than the route's maxDuration, so an unfinished request's lock outlives the function.
const PAYOUT_LOCK_SECONDS = 180;
const TX_TIMEOUT_MS = 30_000;

const SWAP_ABI = parseAbi([
  "function swap() payable returns (uint256)",
  "event EthSwapped(address indexed payer, uint256 ethIn, uint256 tusdOut, uint256 rate)",
]);
const TUSD_ERC20_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function transfer(address to, uint256 amount) returns (bool)",
]);

/** A locally signed transaction, persisted before broadcast so a retry never sends a second one. */
export type SignedBridgeTx = {
  hash: Hex;
  raw: Hex;
  nonce: number;
};

export type BridgePayoutWallet = {
  prepareSwap(ethWei: bigint): Promise<SignedBridgeTx>;
  prepareTransfer(to: Address, amount: bigint): Promise<SignedBridgeTx>;
  broadcast(raw: Hex): Promise<void>;
};

export type BridgePayoutRecord = {
  sourceTx: Hex;
  uid?: string;
  sender: Address;
  ethWei: string;
  status: "pending" | "paid";
  swapTxHash?: Hex;
  /** Signed before broadcast; kept so a retry rebroadcasts the same transaction instead of a new one. */
  swapRaw?: Hex;
  swapNonce?: number;
  tusdOut?: string;
  payoutTxHash?: Hex;
  payoutRaw?: Hex;
  payoutNonce?: number;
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
  /** Signs locally, then broadcasts the exact persisted bytes. */
  wallet: BridgePayoutWallet;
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
const historyKey = (address: Address) => `${HISTORY_PREFIX}${address.toLowerCase()}`;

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

type DecodedBridgeCall = ReturnType<typeof decodeFunctionData<typeof ETH_BRIDGE_ABI>> & {
  functionName: "wrapAndTransferEthWithRelay";
};

function decodeBridgeCall(data: Hex): DecodedBridgeCall {
  let decoded: ReturnType<typeof decodeFunctionData<typeof ETH_BRIDGE_ABI>>;
  try {
    decoded = decodeFunctionData({ abi: ETH_BRIDGE_ABI, data });
  } catch {
    throw new ApiException("NOT_ALLOWED", "not a Wormhole bridge transaction", 400);
  }
  if (decoded.functionName !== "wrapAndTransferEthWithRelay") {
    throw new ApiException("NOT_ALLOWED", "not a Wormhole bridge transaction", 400);
  }
  return decoded as DecodedBridgeCall;
}

/**
 * Verifies the source-chain call before any tUSD is issued. Pure; used by the payout worker and tests.
 * `issuedQuote` binds every calldata field to what this server quoted (the conversion path requires it).
 */
export function verifySourceBridgeTx(
  txHash: Hex,
  tx: SourceBridgeTx,
  receiptStatus: "success" | "reverted",
  expectedRecipient: Address = BRIDGE_TEAM_RECIPIENT,
  issuedQuote?: EthBridgeQuote,
): VerifiedBridgeTx {
  if (receiptStatus !== "success") {
    throw new ApiException("NOT_ALLOWED", "the bridge transaction failed", 400);
  }
  if (!tx.to || !isAddressEqual(tx.to, ETH_BRIDGE_RELAYER_WITH_REFERRER)) {
    throw new ApiException("NOT_ALLOWED", "not a Wormhole bridge transaction", 400);
  }
  if (!isAddress(tx.from)) throw new ApiException("NOT_ALLOWED", "invalid bridge sender", 400);

  const decoded = decodeBridgeCall(tx.input);
  const [
    tokenBridgeRelayer,
    amount,
    targetChain,
    targetRecipient,
    nonce,
    dstTransferRecipient,
    dstExecutionAddress,
    executionAmount,
    refundAddr,
    signedQuoteBytes,
    relayInstructions,
    feeArgs,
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
  // The rest of the call is what decides whether the bridged ETH can actually arrive.
  if (
    nonce !== 0 ||
    relayInstructions.toLowerCase() !== ETH_BRIDGE_RELAY_INSTRUCTIONS.toLowerCase() ||
    !isAddressEqual(refundAddr, tx.from) ||
    feeArgs.transferTokenFee !== 0n ||
    feeArgs.nativeTokenFee !== 0n ||
    !isAddressEqual(feeArgs.payee, zeroAddress)
  ) {
    throw new ApiException("NOT_ALLOWED", "the bridge call has unexpected parameters", 400);
  }

  if (issuedQuote) {
    const quote = issuedQuote;
    const quoteRecipient = pad(quote.recipient, { size: 32 }).toLowerCase();
    const quoteDst = pad(quote.dstRelayer, { size: 32 }).toLowerCase();
    if (
      !isAddressEqual(quote.recipient, expectedRecipient) ||
      !isAddressEqual(quote.sourceRelayer, ETH_BRIDGE_SOURCE_RELAYER) ||
      !isAddressEqual(quote.relayerWithReferrer, ETH_BRIDGE_RELAYER_WITH_REFERRER) ||
      quote.srcWormholeChain !== 10002 ||
      quote.dstWormholeChain !== ETH_BRIDGE_DST_WORMHOLE_CHAIN ||
      quote.dstChainId !== optimismSepolia.id ||
      amount.toString() !== quote.ethWei ||
      executionAmount.toString() !== quote.executionFee ||
      tx.value.toString() !== quote.totalValueWei ||
      target !== quoteRecipient ||
      dstTransferRecipient.toLowerCase() !== quoteDst ||
      dstExecutionAddress.toLowerCase() !== quoteDst ||
      signedQuoteBytes.toLowerCase() !== quote.signedQuote.toLowerCase() ||
      relayInstructions.toLowerCase() !== quote.relayInstructions.toLowerCase()
    ) {
      throw new ApiException("NOT_ALLOWED", "the bridge transaction does not match its quote", 400);
    }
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
  const source = { from: tx.from, to: tx.to, input: tx.input, value: tx.value };
  const verified = verifySourceBridgeTx(txHash, source, receipt.status, deps.recipient);
  const decoded = decodeBridgeCall(tx.input);
  const [, amount, , targetRecipient, , , , executionAmount, , signedQuoteBytes] = decoded.args;
  const issued = {
    signedQuote: signedQuoteBytes,
    ethWei: amount.toString(),
    executionFee: executionAmount.toString(),
    totalValueWei: tx.value.toString(),
    recipient: getAddress(`0x${targetRecipient.toLowerCase().slice(-40)}`),
  };
  const quote = await deps.store.get<EthBridgeQuote>(bridgeQuoteKey(issued));
  if (!quote) throw new ApiException("NOT_ALLOWED", "the bridge transaction does not match an issued quote", 400);
  return verifySourceBridgeTx(txHash, source, receipt.status, deps.recipient, quote);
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

function errorText(error: unknown): string {
  if (error !== null && typeof error === "object") {
    const e = error as { shortMessage?: unknown; details?: unknown; message?: unknown };
    return [e.shortMessage, e.details, e.message]
      .filter((value): value is string => typeof value === "string")
      .join(" ")
      .toLowerCase();
  }
  return String(error).toLowerCase();
}

/**
 * "sent" keeps the persisted raw transaction and waits/rebroadcasts it.
 * "rejected" means the node definitely did not accept it (nonce already used or fee too low for
 * its slot), so the recorded step can be dropped and safely signed afresh.
 */
async function broadcastOrClassify(deps: BridgePayoutDeps, raw: Hex): Promise<"sent" | "rejected"> {
  try {
    await deps.wallet.broadcast(raw);
    return "sent";
  } catch (error) {
    const text = errorText(error);
    if (/already known|alreadyknown|known transaction/.test(text)) return "sent";
    if (/nonce too low|nonce has already been used|nonce is too low|replacement transaction underpriced|underpriced/.test(text)) {
      return "rejected";
    }
    // A timeout or transport error is not proof of rejection: keep the signed bytes for a retry.
    return "sent";
  }
}

async function quickReceipt(client: AnyPublicClient, hash: Hex): Promise<TransactionReceipt | null> {
  try {
    return await client.getTransactionReceipt({ hash });
  } catch {
    return null;
  }
}

async function advanceBridgePayout(
  deps: BridgePayoutDeps,
  key: string,
  record: BridgePayoutRecord,
): Promise<BridgePayoutResult> {
  let next = { ...record };
  const ethWei = BigInt(next.ethWei);
  const save = async (patch: Partial<BridgePayoutRecord>) => {
    next = { ...next, ...patch, updatedAt: deps.now() };
    await deps.store.set(key, next);
  };

  try {
    // A persisted payout tx is finished first, so a retry can never send a second transfer.
    if (next.payoutTxHash) {
      const hash = next.payoutTxHash;
      let paid = await quickReceipt(deps.opClient, hash);
      if (!paid && next.payoutRaw) {
        const attempt = await broadcastOrClassify(deps, next.payoutRaw);
        if (attempt === "rejected") {
          await save({ payoutTxHash: undefined, payoutRaw: undefined, payoutNonce: undefined });
        } else {
          paid = await receiptFor(deps.opClient, hash);
        }
      } else if (!paid) {
        paid = await receiptFor(deps.opClient, hash);
      }
      if (next.payoutTxHash) {
        if (!paid) return result(next, "payout_in_progress");
        if (paid.status === "success") {
          await save({ status: "paid" });
          await recordPayoutAudit(deps, next);
          return result(next);
        }
        await save({ payoutTxHash: undefined, payoutRaw: undefined, payoutNonce: undefined });
        throw new ApiException("CHAIN_ERROR", "the tUSD transfer reverted", 502);
      }
    }

    // A persisted swap tx is finished or rebroadcast before a new swap can be signed.
    let swappedDone = false;
    if (next.swapTxHash) {
      const hash = next.swapTxHash;
      let swapped = await quickReceipt(deps.opClient, hash);
      if (!swapped && next.swapRaw) {
        const attempt = await broadcastOrClassify(deps, next.swapRaw);
        if (attempt === "rejected") {
          await save({ swapTxHash: undefined, swapRaw: undefined, swapNonce: undefined, tusdOut: undefined });
        } else {
          swapped = await receiptFor(deps.opClient, hash);
        }
      } else if (!swapped) {
        swapped = await receiptFor(deps.opClient, hash);
      }
      if (next.swapTxHash) {
        if (!swapped) return result(next, "payout_in_progress");
        if (swapped.status !== "success") {
          await save({ swapTxHash: undefined, swapRaw: undefined, swapNonce: undefined, tusdOut: undefined });
          throw new ApiException("CHAIN_ERROR", "the ETH to tUSD swap reverted", 502);
        }
        const minted = swapOutput(swapped);
        if (minted > 0n && minted.toString() !== next.tusdOut) await save({ tusdOut: minted.toString() });
        swappedDone = true;
      }
    }

    if (!swappedDone) {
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
      const signed = await deps.wallet.prepareSwap(ethWei);
      await save({
        swapTxHash: signed.hash,
        swapRaw: signed.raw,
        swapNonce: signed.nonce,
        tusdOut: expectedOut.toString(),
      });
      if ((await broadcastOrClassify(deps, signed.raw)) === "rejected") {
        await save({ swapTxHash: undefined, swapRaw: undefined, swapNonce: undefined, tusdOut: undefined });
        return result(next, "payout_in_progress");
      }
      const swapped = await receiptFor(deps.opClient, signed.hash);
      if (!swapped) return result(next, "payout_in_progress");
      if (swapped.status !== "success") {
        await save({ swapTxHash: undefined, swapRaw: undefined, swapNonce: undefined, tusdOut: undefined });
        throw new ApiException("CHAIN_ERROR", "the ETH to tUSD swap reverted", 502);
      }
      const minted = swapOutput(swapped);
      if (minted > 0n && minted.toString() !== next.tusdOut) await save({ tusdOut: minted.toString() });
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
    const signed = await deps.wallet.prepareTransfer(next.sender, tusdOut);
    await save({ payoutTxHash: signed.hash, payoutRaw: signed.raw, payoutNonce: signed.nonce });
    if ((await broadcastOrClassify(deps, signed.raw)) === "rejected") {
      await save({ payoutTxHash: undefined, payoutRaw: undefined, payoutNonce: undefined });
      return result(next, "payout_in_progress");
    }
    const paid = await receiptFor(deps.opClient, signed.hash);
    if (!paid) return result(next, "payout_in_progress");
    if (paid.status !== "success") {
      await save({ payoutTxHash: undefined, payoutRaw: undefined, payoutNonce: undefined });
      throw new ApiException("CHAIN_ERROR", "the tUSD transfer reverted", 502);
    }
    await save({ status: "paid" });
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
    // The background worker reads this list; a duplicate from a lost SET reply is harmless.
    await deps.store.lpush(PENDING_KEY, hash).catch(() => {});
    await deps.store.ltrim(PENDING_KEY, 0, PENDING_MAX - 1).catch(() => {});
    // Per-wallet index for the activity page. No uid is exposed by the history listing.
    const walletHistory = historyKey(record.sender);
    await deps.store.lpush(walletHistory, hash).catch(() => {});
    await deps.store.ltrim(walletHistory, 0, HISTORY_MAX - 1).catch(() => {});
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

export type BridgeHistoryItem = Pick<
  BridgePayoutRecord,
  "sourceTx" | "sender" | "ethWei" | "status" | "tusdOut" | "swapTxHash" | "payoutTxHash" | "createdAt" | "updatedAt"
>;

/** Recent bridge requests for one wallet, newest first. Public chain data; never includes the uid. */
export async function listBridgeHistory(store: Store, address: Address, limit = 20): Promise<BridgeHistoryItem[]> {
  const count = Math.min(HISTORY_MAX, Math.max(1, Math.trunc(limit)));
  const listed = await store.lrange<unknown>(historyKey(address), 0, count - 1);
  const hashes = [...new Set(listed.filter((value): value is string => (
    typeof value === "string" && /^0x[0-9a-fA-F]{64}$/.test(value)
  )).map((value) => value.toLowerCase()))];
  const items: BridgeHistoryItem[] = [];
  for (const hash of hashes) {
    const record = await store.get<BridgePayoutRecord>(requestKey(hash as Hex));
    if (!record || record.sender.toLowerCase() !== address.toLowerCase()) continue;
    items.push({
      sourceTx: record.sourceTx,
      sender: record.sender,
      ethWei: record.ethWei,
      status: record.status,
      ...(record.tusdOut ? { tusdOut: record.tusdOut } : {}),
      ...(record.swapTxHash ? { swapTxHash: record.swapTxHash } : {}),
      ...(record.payoutTxHash ? { payoutTxHash: record.payoutTxHash } : {}),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    });
  }
  return items;
}

export type BridgeWorkerResult = {
  checked: number;
  paid: number;
  pending: number;
  errors: number;
};

/** Processes pending bridge requests without a browser. A scheduler calls this route. */
export async function processPendingBridges(
  deps: BridgePayoutDeps,
  limit = 2,
): Promise<BridgeWorkerResult> {
  const summary: BridgeWorkerResult = { checked: 0, paid: 0, pending: 0, errors: 0 };
  const listed = await deps.store.lrange<unknown>(PENDING_KEY, 0, PENDING_MAX - 1);
  const hashes = [...new Set(listed.filter((value): value is string => (
    typeof value === "string" && /^0x[0-9a-fA-F]{64}$/.test(value)
  )).map((value) => value.toLowerCase()))].slice(0, limit);

  for (const value of hashes) {
    const hash = value as Hex;
    const record = await deps.store.get<BridgePayoutRecord>(requestKey(hash));
    if (!record || record.status === "paid") continue;
    summary.checked++;
    try {
      const outcome = await convertBridge(deps, hash);
      if (outcome.status === "paid") summary.paid++;
      else summary.pending++;
    } catch (error) {
      if (error instanceof ApiException && error.code === "BUSY") {
        summary.pending++;
        continue;
      }
      summary.errors++;
      console.error(describeError(error));
    }
  }
  return summary;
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
  const walletClient = createWalletClient({ account, chain: optimismSepolia, transport: opTransport });

  const prepare = async (request: { to: Address; data: Hex; value?: bigint }): Promise<SignedBridgeTx> => {
    const prepared = await walletClient.prepareTransactionRequest({
      account,
      chain: optimismSepolia,
      to: request.to,
      data: request.data,
      ...(request.value !== undefined ? { value: request.value } : {}),
    });
    const raw = await walletClient.signTransaction(prepared);
    return { raw, hash: keccak256(raw), nonce: Number(prepared.nonce) };
  };

  return {
    store,
    now: unixNow,
    sourceClient,
    opClient,
    wallet: {
      prepareSwap: (ethWei) => prepare({
        to: ETH_TO_TUSD_SWAP,
        data: encodeFunctionData({ abi: SWAP_ABI, functionName: "swap" }),
        value: ethWei,
      }),
      prepareTransfer: (to, amount) => prepare({
        to: TUSD_ADDRESS,
        data: encodeFunctionData({ abi: TUSD_ERC20_ABI, functionName: "transfer", args: [to, amount] }),
      }),
      broadcast: async (raw) => {
        await opClient.sendRawTransaction({ serializedTransaction: raw });
      },
    },
    account: account.address,
    recipient: account.address,
    readRate: () => readTusdPerEth(opRpcUrl),
  };
}
