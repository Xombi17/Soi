// Spec 3.2 and 3.3: the ProtectedBooking contract on Arbitrum. Every failed read is CHAIN_ERROR: it
// must never look like status none, where a payer would think nothing was paid in.
import { BOOKING_STATUSES, type Hex } from "@ethcm/api";
import {
  type Chain,
  createPublicClient,
  getAbiItem,
  http,
  isAddressEqual,
  isHash,
  parseAbi,
  type Transport,
  zeroHash,
} from "viem";
import { arbitrum, arbitrumSepolia } from "viem/chains";

import { describeError } from "@/lib/errors";

import { BOOKING_ABI, bookingFields } from "./booking-abi";
import { chainError, contractAddress, required, rpcUrl } from "./settings";
import type { BookingClient, ChainBooking, ChainOffer } from "./types";

const CHAINS: readonly Chain[] = [arbitrum, arbitrumSepolia];
const KLEROS_CORE: Record<number, Hex> = {
  [arbitrum.id]: "0x991d2df165670b9cac3B022f4B68D65b664222ea",
  [arbitrumSepolia.id]: "0xE8442307d36e9bf6aB27F1A009F95CE8E11C3479",
};
const KLEROS_ABI = parseAbi(["function arbitrationCost(bytes extraData) view returns (uint256)"]);
const STATUS_CHANGED = getAbiItem({ abi: BOOKING_ABI, name: "BookingStatusChanged" });
const RULED = getAbiItem({ abi: BOOKING_ABI, name: "Ruled" });

// The status route is polled, so a stuck RPC must not hold it for long.
const RPC_TIMEOUT_MS = 5_000;

function configuredBookingChain(): Chain {
  const id = process.env.BOOKING_CHAIN_ID || String(arbitrum.id);
  const chain = CHAINS.find((c) => String(c.id) === id);
  if (!chain) throw new Error("BOOKING_CHAIN_ID must be 42161 or 421614");
  return chain;
}

// Required: the public RPCs refuse a log query over more than 10,000,000 blocks.
function configuredFromBlock(): bigint {
  const value = required("BOOKING_FROM_BLOCK");
  if (!/^\d+$/.test(value) || BigInt(value) === 0n) {
    throw new Error("BOOKING_FROM_BLOCK must be a positive whole number");
  }
  return BigInt(value);
}

/** `transport` replaces the RPC in tests. */
export function createLiveBooking({ transport }: { transport?: Transport } = {}): BookingClient {
  const chain = configuredBookingChain();
  const contract = contractAddress("BOOKING_ADDRESS");
  const url = rpcUrl("ARBITRUM_RPC_URL");
  const fromBlock = configuredFromBlock();

  const reader = createPublicClient({
    chain,
    transport: transport ?? http(url, { timeout: RPC_TIMEOUT_MS, retryCount: 1 }),
  });

  // viem does not check this on reads. Only a success is remembered.
  let chainConfirmed = false;

  async function confirmChain(): Promise<void> {
    if (chainConfirmed) return;
    let id;
    try {
      id = await reader.getChainId();
    } catch (e) {
      throw chainError("could not reach the booking chain", e);
    }
    if (id !== chain.id) throw chainError("the booking RPC is on another chain");
    chainConfirmed = true;
  }

  async function readBooking(id: Hex) {
    try {
      const result = await reader.readContract({
        address: contract,
        abi: BOOKING_ABI,
        functionName: "bookings",
        args: [id],
      });
      return bookingFields(result);
    } catch (e) {
      throw chainError("could not read the booking", e);
    }
  }

  // Only the tx links come from the logs, so losing them must not hide the status.
  async function readTxHashes(id: Hex): Promise<Hex[]> {
    try {
      const logs = await reader.getLogs({
        address: contract,
        event: STATUS_CHANGED,
        args: { bookingId: id },
        fromBlock,
        toBlock: "latest",
      });
      return logs.map((log) => log.transactionHash);
    } catch (e) {
      console.error(describeError(e));
      return [];
    }
  }

  function statusOf(index: number) {
    const status = BOOKING_STATUSES[index];
    if (!status) throw chainError("the contract returned an unknown booking status");
    return status;
  }

  async function readRulingPayout(
    id: Hex,
    ruling: bigint,
    amount: bigint,
  ): Promise<ChainBooking["rulingPayout"]> {
    try {
      const logs = await reader.getLogs({
        address: contract,
        event: RULED,
        args: { bookingId: id },
        fromBlock,
        toBlock: "latest",
        strict: true,
      });
      const [log] = logs;
      if (logs.length !== 1 || !log) return;
      const { blockHash, blockNumber, transactionHash: txHash, args } = log;
      if (
        log.removed !== false ||
        blockNumber === null || blockNumber < fromBlock ||
        !blockHash || !isHash(blockHash) || blockHash === zeroHash ||
        !txHash || !isHash(txHash) || txHash === zeroHash ||
        !isAddressEqual(log.address, contract) ||
        args.bookingId.toLowerCase() !== id.toLowerCase() ||
        args.ruling !== ruling ||
        args.payerPaid + args.sellerPaid !== amount
      ) return;
      return { payerPaid: args.payerPaid, sellerPaid: args.sellerPaid, txHash };
    } catch (e) {
      console.error(describeError(e));
    }
  }

  return {
    chainId: chain.id,
    contract,

    async getOffer(id): Promise<ChainOffer> {
      await confirmChain();
      const [fields, block] = await Promise.all([
        readBooking(id),
        reader.getBlock().catch((e: unknown) => {
          throw chainError("could not read the chain's time", e);
        }),
      ]);
      const { seller, amount, serviceTime, acceptDeadline, complaintWindow, termsHash } = fields;
      return {
        status: statusOf(fields.status),
        seller,
        amount,
        serviceTime,
        acceptDeadline,
        complaintWindow,
        termsHash,
        chainTime: block.timestamp,
      };
    },

    async getBooking(id, { includeTxHashes = true } = {}): Promise<ChainBooking> {
      await confirmChain();
      const [fields, txHashes] = await Promise.all([
        readBooking(id),
        includeTxHashes ? readTxHashes(id) : [],
      ]);
      const status = statusOf(fields.status);
      const ruled = status === "ruled";
      if (ruled && fields.ruling > 3n) throw chainError("the contract returned an unknown ruling");
      const rulingPayout = ruled && includeTxHashes
        ? await readRulingPayout(id, fields.ruling, fields.amount)
        : undefined;
      return {
        status,
        ...(status !== "none" && { payer: fields.payer }),
        // 0 is a real dispute id and a real ruling, so only the status says whether they exist.
        ...((ruled || status === "disputed") && { disputeId: fields.disputeId }),
        ...(ruled && { ruling: Number(fields.ruling) }),
        ...(rulingPayout && { rulingPayout }),
        termsHash: fields.termsHash,
        txHashes,
      };
    },

    async arbitrationCost(extraData) {
      await confirmChain();
      try {
        return await reader.readContract({
          address: KLEROS_CORE[chain.id]!,
          abi: KLEROS_ABI,
          functionName: "arbitrationCost",
          args: [extraData],
        });
      } catch (e) {
        throw chainError("could not read the arbitration cost", e);
      }
    },
  };
}
