// Spec 3.1 and 3.3: the Quick Pay contract on Optimism. Every failure is CHAIN_ERROR, except a
// payment that the chain itself says is missing or does not match.
import type { Hex } from "@ethcm/api";
import {
  BaseError,
  type Chain,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  ExecutionRevertedError,
  http,
  isAddressEqual,
  parseEventLogs,
  TransactionReceiptNotFoundError,
  type Transport,
  WaitForTransactionReceiptTimeoutError,
} from "viem";
import { optimism, optimismSepolia } from "viem/chains";

import { ApiException } from "@/lib/errors";

import { chainError, contractAddress, keyAccount, required, rpcUrl } from "./settings";
import { TREASURY_ABI } from "./treasury-abi";
import type { ChainClient, ChainOrder, ChainOrderStatus, ExpectedPayment } from "./types";

const CHAINS: readonly Chain[] = [optimism, optimismSepolia];
/** Quick Pay took USDC here until 27 Dec 2026. Its receipts are still shown. */
const USDC_TREASURY: Hex = "0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0";
/** The contract's `enum Status`, in its order. */
const STATUSES: readonly ChainOrderStatus[] = [
  "none",
  "paid",
  "processing",
  "settled",
  "refunded",
];
/** An order only moves up these, so a lower one than already read comes from a node behind. */
const RANK: Record<ChainOrderStatus, number> = {
  none: 0,
  paid: 1,
  processing: 2,
  settled: 3,
  refunded: 3,
};
// Forgotten in time so that a reorg, which can move an order back, is believed in the end.
const SEEN_MS = 60_000;
const SEEN_ORDERS = 1_000;

const PAYMENT_WAIT_MS = 20_000;
const MINE_WAIT_MS = 30_000;
const VISIBLE_WAIT_MS = 10_000;
const VISIBLE_POLL_MS = 500;
// The part of VISIBLE_WAIT_MS that may go before a send, on reverts from a node that is behind.
// The rest is for after it: together they keep a settle call under its 120 s.
const REVERT_WAIT_MS = 5_000;
const CHECK_MS = 5_000;
const SEND_ATTEMPTS = 3;
// Another tx of the operator holds the nonce this one was given.
export const NONCE_CLASH = /nonce too low|replacement transaction underpriced|already known/i;

/** Quick Pay only: booking has its own client in booking-live.ts. */
export type LiveChainClient = Pick<ChainClient, "mode" | "treasury"> & {
  /** Checks the RPC chain, contract code, key holders and operator's ETH balance. */
  check(): Promise<void>;
};

export function configuredChain(): Chain {
  const id = process.env.TREASURY_CHAIN_ID || String(optimism.id);
  const chain = CHAINS.find((c) => String(c.id) === id);
  if (!chain) throw new Error("TREASURY_CHAIN_ID must be 10 or 11155420");
  return chain;
}

export function configuredTreasury(): Hex {
  return contractAddress("TREASURY_ADDRESS");
}

function operatorAccount() {
  const key = required("OPERATOR_KEY");
  if (key.toLowerCase() === process.env.QUOTE_SIGNER_KEY?.toLowerCase()) {
    throw new Error("OPERATOR_KEY must differ from QUOTE_SIGNER_KEY");
  }
  const account = keyAccount(key);
  if (!account) throw new Error("OPERATOR_KEY is not a valid private key");
  return account;
}

function notFound(): never {
  throw new ApiException("TX_NOT_FOUND", "no matching payment in that transaction");
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const isRevert = (e: unknown) =>
  e instanceof BaseError &&
  e.walk(
    (cause) =>
      cause instanceof ContractFunctionRevertedError || cause instanceof ExecutionRevertedError,
  ) !== null;

/** `transport` replaces the RPC in tests. */
export function createLiveChain({ transport }: { transport?: Transport } = {}): LiveChainClient {
  const chain = configuredChain();
  const contract = configuredTreasury();
  const url = rpcUrl("OPTIMISM_RPC_URL");
  const account = operatorAccount();

  const rpc = transport ?? http(url);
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

  const seen = new Map<string, { order: ChainOrder; until: number }>();

  function newest(orderId: Hex, order: ChainOrder): ChainOrder {
    const key = orderId.toLowerCase();
    const last = seen.get(key);
    if (last && Date.now() < last.until && RANK[order.status] < RANK[last.order.status]) {
      return last.order;
    }
    // Deleted first so that the map's order stays oldest first.
    seen.delete(key);
    if (order.status !== "none") {
      seen.set(key, { order, until: Date.now() + SEEN_MS });
      if (seen.size > SEEN_ORDERS) seen.delete(seen.keys().next().value!);
    }
    return order;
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

    // The receipt and the next read can come from different nodes.
    await untilVisible(
      expected.orderId,
      (status) => status !== "none",
      "the payment is not on the contract yet",
    );
  }

  async function getOrder(orderId: Hex, from: Hex = contract): Promise<ChainOrder> {
    let order;
    try {
      order = await reader.readContract({
        address: from,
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
    return newest(orderId, {
      payer,
      tokenAmount,
      refundableAt: Number(refundableAt),
      processingAt: Number(processingAt),
      status,
    });
  }

  // A node that is behind reverts a valid call, so a revert is believed only after `until`, or
  // once the order is already where the call would take it. Nothing has been sent at this point.
  async function rehearse(
    orderId: Hex,
    reached: ChainOrderStatus,
    until: number,
    run: () => Promise<bigint>,
  ): Promise<bigint> {
    for (;;) {
      try {
        return await run();
      } catch (e) {
        if (!isRevert(e) || Date.now() >= until) throw e;
        const status = await getOrder(orderId).then(
          (order) => order.status,
          () => "none" as const,
        );
        if (RANK[status] >= RANK[reached]) throw e;
        await sleep(VISIBLE_POLL_MS);
      }
    }
  }

  // The pending nonce is read again on each attempt: two orders settling at once would
  // otherwise both take the same one, and a node that is behind gives an old one.
  async function submit(
    rehearsal: () => Promise<bigint>,
    send: (nonce: number, gas: bigint) => Promise<Hex>,
  ): Promise<Hex> {
    for (let attempt = 1; ; attempt++) {
      try {
        const gas = await rehearsal();
        const nonce = await reader.getTransactionCount({
          address: account.address,
          blockTag: "pending",
        });
        return await send(nonce, gas);
      } catch (e) {
        const clash = e instanceof BaseError && NONCE_CLASH.test(e.details);
        if (!clash || attempt === SEND_ATTEMPTS) throw e;
        await sleep(VISIBLE_POLL_MS);
      }
    }
  }

  // A load-balanced RPC can answer the next read from a node that has not seen the block yet.
  async function untilVisible(
    orderId: Hex,
    visible: (status: ChainOrderStatus) => boolean,
    late: string,
    waitMs = VISIBLE_WAIT_MS,
  ): Promise<void> {
    const deadline = Date.now() + waitMs;
    let failure: unknown;
    for (;;) {
      try {
        if (visible((await getOrder(orderId)).status)) return;
      } catch (e) {
        // The tx is already mined, so a failed read is worth repeating.
        failure = e;
      }
      if (Date.now() >= deadline) throw chainError(late, failure);
      await sleep(VISIBLE_POLL_MS);
    }
  }

  async function write(
    name: "markProcessing" | "recordSettlement",
    orderId: Hex,
    reached: ChainOrderStatus,
    run: () => Promise<bigint>,
    send: (nonce: number, gas: bigint) => Promise<Hex>,
  ): Promise<Hex> {
    try {
      const started = Date.now();
      const hash = await submit(
        () => rehearse(orderId, reached, started + REVERT_WAIT_MS, run),
        send,
      );
      const waited = Math.min(Date.now() - started, REVERT_WAIT_MS);
      // A replacement on the same nonce could be another order's tx, so none is followed.
      const receipt = await reader.waitForTransactionReceipt({
        hash,
        checkReplacement: false,
        timeout: MINE_WAIT_MS,
      });
      if (receipt.status !== "success") {
        throw chainError(`${name} reverted`, new Error(`reverted tx ${hash}`));
      }
      await untilVisible(
        orderId,
        (status) => status === reached,
        "the tx was mined but the new order status is not visible",
        VISIBLE_WAIT_MS - waited,
      );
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
      getOrder: (orderId) => getOrder(orderId),
      ...(chain.id === optimismSepolia.id && !isAddressEqual(contract, USDC_TREASURY)
        ? { getPastOrder: (orderId: Hex) => getOrder(orderId, USDC_TREASURY) }
        : {}),

      markProcessing(orderId) {
        const call = {
          address: contract,
          abi: TREASURY_ABI,
          functionName: "markProcessing",
          args: [orderId],
          account,
        } as const;
        return write(
          "markProcessing",
          orderId,
          "processing",
          async () => {
            await reader.simulateContract(call);
            // By address: with the local account viem would also prepare a whole tx, nonce included.
            return reader.estimateContractGas({ ...call, account: account.address });
          },
          (nonce, gas) => writer.writeContract({ ...call, nonce, gas }),
        );
      },

      recordSettlement(orderId, transRefHash) {
        const call = {
          address: contract,
          abi: TREASURY_ABI,
          functionName: "recordSettlement",
          args: [orderId, transRefHash],
          account,
        } as const;
        return write(
          "recordSettlement",
          orderId,
          "settled",
          async () => {
            await reader.simulateContract(call);
            return reader.estimateContractGas({ ...call, account: account.address });
          },
          (nonce, gas) => writer.writeContract({ ...call, nonce, gas }),
        );
      },
    },

    async check() {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(chainError("the RPC did not answer in time")), CHECK_MS);
      });
      const keyHolder = (functionName: "operator" | "quoteSigner") =>
        reader.readContract({ address: contract, abi: TREASURY_ABI, functionName });
      try {
        const [id, code] = await Promise.race([
          Promise.all([reader.getChainId(), reader.getCode({ address: contract })]),
          late,
        ]);
        if (id !== chain.id) throw chainError("the RPC is on another chain");
        if (!code) throw chainError("there is no contract at TREASURY_ADDRESS");

        const [operator, signer] = await Promise.race([
          Promise.all([keyHolder("operator"), keyHolder("quoteSigner")]).catch((e: unknown) => {
            throw chainError("could not read the contract's operator and quoteSigner", e);
          }),
          late,
        ]);
        if (!isAddressEqual(operator, account.address)) {
          throw chainError(`OPERATOR_KEY is not the key of the contract's operator ${operator}`);
        }
        const signing = keyAccount(process.env.QUOTE_SIGNER_KEY ?? "");
        if (!signing) {
          throw chainError(
            `QUOTE_SIGNER_KEY is missing or invalid: the contract's quoteSigner is ${signer}`,
          );
        }
        if (!isAddressEqual(signer, signing.address)) {
          throw chainError(`QUOTE_SIGNER_KEY is not the key of the contract's quoteSigner ${signer}`);
        }
        const balance = await Promise.race([
          reader.getBalance({ address: account.address }).catch((e: unknown) => {
            throw chainError("could not read the operator's ETH balance", e);
          }),
          late,
        ]);
        if (balance === 0n) throw chainError("the operator has no ETH for gas");
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
