import { decodeEventLog, parseAbi } from "viem";
import type { Hex } from "@ethcm/api";

const ABI = parseAbi([
  "event PaymentReceived(bytes32 indexed orderId, address indexed payer, bytes32 qrCommitment, uint256 thbSatang, uint256 tokenAmount, uint256 refundableAt)",
  "event ProcessingStarted(bytes32 indexed orderId, uint256 processingAt)",
  "event Settled(bytes32 indexed orderId, address indexed treasury, uint256 tokenAmount, bytes32 transRefHash)",
  "event Refunded(bytes32 indexed orderId, address indexed payer, uint256 tokenAmount, address caller)",
  "event BookingStatusChanged(bytes32 indexed bookingId, uint8 status)",
  "event Ruled(bytes32 indexed bookingId, uint256 ruling, uint256 sellerPaid, uint256 payerPaid)",
  "event DisputeRequest(address indexed _arbitrator, uint256 indexed _arbitratorDisputeID, uint256 _templateId)",
]);

/** As JSON-RPC gives it. */
export type RawLog = {
  topics: Hex[];
  data: Hex;
  transactionHash: Hex;
  blockNumber: Hex;
  logIndex: Hex;
  removed?: boolean;
};

export const ORDER = { Paid: 1, Processing: 2, Settled: 3, Refunded: 4 } as const;
export const BOOKING = { Offered: 1, Accepted: 2, Released: 3, Disputed: 4, Ruled: 5, Refunded: 6 } as const;

export type Entry = { status: number; txHash: Hex; blockNumber: bigint; logIndex: number };
export type OrderRecord = {
  orderId: Hex; payer: Hex; satang: bigint; usdc: bigint; history: Entry[];
  /** Who sent the refund: the payer or Soi's server. */
  refundedBy?: Hex;
};
export type BookingRecord = {
  bookingId: Hex; history: Entry[];
  /** Not in any log until a ruling: read from the contract. */
  amount?: bigint;
  disputeId?: bigint; ruling?: number;
};

const entry = (status: number, log: RawLog): Entry =>
  ({ status, txHash: log.transactionHash, blockNumber: BigInt(log.blockNumber), logIndex: Number(log.logIndex) });

const order = (a: Entry, b: Entry) => Number(a.blockNumber - b.blockNumber) || a.logIndex - b.logIndex;
export const newestFirst = (a: { history: Entry[] }, b: { history: Entry[] }) => order(b.history.at(-1)!, a.history.at(-1)!);

function decoded(logs: readonly RawLog[]) {
  const sorted = logs.filter((log) => !log.removed).sort((a, b) => order(entry(0, a), entry(0, b)));
  return sorted.flatMap((log) => {
    try {
      return [{ log, event: decodeEventLog({ abi: ABI, data: log.data, topics: log.topics as [Hex, ...Hex[]] }) }];
    } catch {
      return [];
    }
  });
}

// Neither contract repeats a status, so a second one is the same event re-mined at another position.
function add(history: Entry[], next: Entry) {
  if (!history.some((e) => e.status === next.status)) history.push(next);
}

export function parseOrders(logs: readonly RawLog[]): OrderRecord[] {
  const orders = new Map<Hex, OrderRecord>();
  for (const { log, event } of decoded(logs)) {
    if (event.eventName === "PaymentReceived") {
      const { orderId, payer, thbSatang, tokenAmount } = event.args;
      if (!orders.has(orderId))
        orders.set(orderId, { orderId, payer, satang: thbSatang, usdc: tokenAmount, history: [entry(ORDER.Paid, log)] });
    } else if (event.eventName === "ProcessingStarted" || event.eventName === "Settled" || event.eventName === "Refunded") {
      // Without its payment the history is incomplete: the next read brings it.
      const record = orders.get(event.args.orderId);
      if (!record) continue;
      if (event.eventName === "Refunded") record.refundedBy = event.args.caller;
      add(record.history, entry(ORDER[event.eventName === "ProcessingStarted" ? "Processing" : event.eventName], log));
    }
  }
  return [...orders.values()].sort(newestFirst);
}

export function parseBookings(logs: readonly RawLog[]): BookingRecord[] {
  const bookings = new Map<Hex, BookingRecord>();
  const disputes = new Map<Hex, bigint>();
  const known: number[] = Object.values(BOOKING);
  for (const { log, event } of decoded(logs)) {
    if (event.eventName === "BookingStatusChanged") {
      const { bookingId, status } = event.args;
      if (!known.includes(status)) continue;
      let record = bookings.get(bookingId);
      if (!record) {
        if (status !== BOOKING.Offered) continue;
        bookings.set(bookingId, (record = { bookingId, history: [] }));
      }
      add(record.history, entry(status, log));
    } else if (event.eventName === "Ruled") {
      const record = bookings.get(event.args.bookingId);
      if (record) record.ruling = Number(event.args.ruling);
    } else if (event.eventName === "DisputeRequest") {
      disputes.set(log.transactionHash, event.args._arbitratorDisputeID);
    }
  }
  // dispute() emits the status change and DisputeRequest in one transaction.
  for (const record of bookings.values()) {
    const filed = record.history.find((e) => e.status === BOOKING.Disputed);
    if (filed) record.disputeId = disputes.get(filed.txHash);
  }
  return [...bookings.values()].sort(newestFirst);
}
