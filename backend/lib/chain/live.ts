// Spec 3.1 and 3.3: the Quick Pay contract on Optimism. Every failure is CHAIN_ERROR, except a
// payment that the chain itself says is missing or does not match.
import type { Hex } from "@ethcm/api";
import {
  BaseError,
  type Chain,
  createPublicClient,
  createWalletClient,
  getAddress,
  http,
  isAddress,
  isAddressEqual,
  parseEventLogs,
  TransactionReceiptNotFoundError,
  type Transport,
  WaitForTransactionReceiptTimeoutError,
  zeroAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { optimism, optimismSepolia } from "viem/chains";

import { ApiException } from "@/lib/errors";

import { TREASURY_ABI } from "./treasury-abi";
import type { ChainClient, ChainOrder, ChainOrderStatus, ExpectedPayment } from "./types";

const CHAINS: readonly Chain[] = [optimism, optimismSepolia];
/** The contract's `enum Status`, in its order. */
const STATUSES: readonly ChainOrderStatus[] = [
  "none",
  "paid",
  "processing",
  "settled",
  "refunded",
];

const PAYMENT_WAIT_MS = 20_000;
const MINE_WAIT_MS = 30_000;
const VISIBLE_WAIT_MS = 10_000;
const VISIBLE_POLL_MS = 500;
const CHECK_MS = 5_000;
const SEND_ATTEMPTS = 3;
// Another tx of the operator holds the nonce this one was given.
const NONCE_CLASH = /nonce too low|replacement transaction underpriced|already known/i;

export type LiveChainClient = ChainClient & {
  /** Rejects unless the RPC is on the configured chain and the contract has code. */
  check(): Promise<void>;
};

// Setting errors name the setting and never the value: two of them are secrets.
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required in live mode`);
  return value;
}

export function configuredChain(): Chain {
  const id = process.env.TREASURY_CHAIN_ID || String(optimism.id);
  const chain = CHAINS.find((c) => String(c.id) === id);
  if (!chain) throw new Error("TREASURY_CHAIN_ID must be 10 or 11155420");
  return chain;
}

export function configuredTreasury(): Hex {
  const value = required("TREASURY_ADDRESS");
  if (!isAddress(value) || value === zeroAddress) {
    throw new Error("TREASURY_ADDRESS is not a valid contract address");
  }
  return getAddress(value);
}

function configuredRpcUrl(): string {
  const url = required("OPTIMISM_RPC_URL");
  if (!/^https?:\/\//.test(url) || !URL.canParse(url)) {
    throw new Error("OPTIMISM_RPC_URL is not an http(s) URL");
  }
  return url;
}

function operatorAccount() {
  const key = required("OPERATOR_KEY");
  if (key.toLowerCase() === process.env.QUOTE_SIGNER_KEY?.toLowerCase()) {
    throw new Error("OPERATOR_KEY must differ from QUOTE_SIGNER_KEY");
  }
  try {
    return privateKeyToAccount(key as Hex);
  } catch {
    throw new Error("OPERATOR_KEY is not a valid private key");
  }
}

function chainError(message: string, cause?: unknown): ApiException {
  return Object.assign(new ApiException("CHAIN_ERROR", message), { cause });
}

function notFound(): never {
  throw new ApiException("TX_NOT_FOUND", "no matching payment in that transaction");
}

function noBooking(): never {
  throw chainError("live booking is not implemented yet");
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** `transport` replaces the RPC in tests. */
export function createLiveChain({ transport }: { transport?: Transport } = {}): LiveChainClient {
  const chain = configuredChain();
  const contract = configuredTreasury();
  const rpcUrl = configuredRpcUrl();
  const account = operatorAccount();

  const rpc = transport ?? http(rpcUrl);
  const reader = createPublicClient({ chain, transport: rpc });
  const writer = createWalletClient({ account, chain, transport: rpc });

  async function paymentReceipt(hash: Hex) {
    try {
      try {
        return await reader.waitForTransactionReceipt({
          hash,
          checkReplacement: false,
          timeout: PAYMENT_WAIT_MS,
        });
      } catch (e) {
        if (!(e instanceof WaitForTransactionReceiptTimeoutError)) throw e;
        // viem's waiter also times out when every lookup failed. Asking once more tells a
        // missing tx from an unreachable RPC.
        return await reader.getTransactionReceipt({ hash });
      }
    } catch (e) {
      if (e instanceof TransactionReceiptNotFoundError) notFound();
      throw chainError("could not read the payment receipt", e);
    }
  }

  async function verifyPayment(txHash: Hex, expected: ExpectedPayment): Promise<void> {
    const receipt = await paymentReceipt(txHash);
    if (receipt.status !== "success") notFound();

    const events = parseEventLogs({
      abi: TREASURY_ABI,
      eventName: "PaymentReceived",
      logs: receipt.logs,
    });
    const paid = events.some(
      ({ address, args }) =>
        isAddressEqual(address, contract) &&
        args.orderId.toLowerCase() === expected.orderId.toLowerCase() &&
        isAddressEqual(args.payer, expected.payer) &&
        args.qrCommitment.toLowerCase() === expected.qrCommitment.toLowerCase() &&
        args.thbSatang === expected.thbSatang &&
        args.tokenAmount === expected.tokenAmount,
    );
    if (!paid) notFound();
  }

  async function getOrder(orderId: Hex): Promise<ChainOrder> {
    let order;
    try {
      order = await reader.readContract({
        address: contract,
        abi: TREASURY_ABI,
        functionName: "orders",
        args: [orderId],
      });
    } catch (e) {
      throw chainError("could not read the order", e);
    }

    const [payer, tokenAmount, refundableAt, processingAt, index] = order;
    const status = STATUSES[index];
    if (!status) throw chainError("the contract returned an unknown order status");
    return {
      payer,
      tokenAmount,
      refundableAt: Number(refundableAt),
      processingAt: Number(processingAt),
      status,
    };
  }

  // The pending nonce is read again on each attempt: two orders settling at once would
  // otherwise both take the same one.
  async function submit(send: (nonce: number) => Promise<Hex>): Promise<Hex> {
    for (let attempt = 1; ; attempt++) {
      try {
        const nonce = await reader.getTransactionCount({
          address: account.address,
          blockTag: "pending",
        });
        return await send(nonce);
      } catch (e) {
        const clash = e instanceof BaseError && NONCE_CLASH.test(e.details);
        if (!clash || attempt === SEND_ATTEMPTS) throw e;
      }
    }
  }

  // A load-balanced RPC can answer the next read from a node that has not seen the block yet.
  async function untilVisible(orderId: Hex, status: ChainOrderStatus): Promise<void> {
    const deadline = Date.now() + VISIBLE_WAIT_MS;
    let failure: unknown;
    for (;;) {
      try {
        if ((await getOrder(orderId)).status === status) return;
      } catch (e) {
        // The tx is already mined, so a failed read is worth repeating.
        failure = e;
      }
      if (Date.now() >= deadline) {
        throw chainError("the tx was mined but the new order status is not visible", failure);
      }
      await sleep(VISIBLE_POLL_MS);
    }
  }

  async function write(
    name: "markProcessing" | "recordSettlement",
    orderId: Hex,
    reached: ChainOrderStatus,
    send: (nonce: number) => Promise<Hex>,
  ): Promise<Hex> {
    try {
      const hash = await submit(send);
      // A replacement on the same nonce could be another order's tx, so none is followed.
      const receipt = await reader.waitForTransactionReceipt({
        hash,
        checkReplacement: false,
        timeout: MINE_WAIT_MS,
      });
      if (receipt.status !== "success") {
        throw chainError(`${name} reverted`, new Error(`reverted tx ${hash}`));
      }
      await untilVisible(orderId, reached);
      return hash;
    } catch (e) {
      if (e instanceof ApiException) throw e;
      throw chainError(`${name} failed`, e);
    }
  }

  return {
    mode: "live",
    treasury: {
      chainId: chain.id,
      contract,
      verifyPayment,
      getOrder,

      markProcessing(orderId) {
        const call = {
          address: contract,
          abi: TREASURY_ABI,
          functionName: "markProcessing",
          args: [orderId],
          account,
        } as const;
        return write("markProcessing", orderId, "processing", async (nonce) => {
          await reader.simulateContract(call);
          return writer.writeContract({ ...call, nonce });
        });
      },

      recordSettlement(orderId, transRefHash) {
        const call = {
          address: contract,
          abi: TREASURY_ABI,
          functionName: "recordSettlement",
          args: [orderId, transRefHash],
          account,
        } as const;
        return write("recordSettlement", orderId, "settled", async (nonce) => {
          await reader.simulateContract(call);
          return writer.writeContract({ ...call, nonce });
        });
      },
    },

    // Phase 4 replaces this.
    booking: {
      chainId: 42161,
      contract: zeroAddress,
      async getBooking() {
        noBooking();
      },
      async arbitrationCost() {
        noBooking();
      },
    },

    async check() {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(chainError("the RPC did not answer in time")), CHECK_MS);
      });
      try {
        const [id, code] = await Promise.race([
          Promise.all([reader.getChainId(), reader.getCode({ address: contract })]),
          late,
        ]);
        if (id !== chain.id) throw chainError("the RPC is on another chain");
        if (!code) throw chainError("there is no contract at TREASURY_ADDRESS");
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
