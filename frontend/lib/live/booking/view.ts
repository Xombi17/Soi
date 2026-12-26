import type { Hex } from "@ethcm/api";
import type { StoredBooking } from "./store.ts";

/** The contract's `Status` enum. */
export const STATUS = { None: 0, Offered: 1, Accepted: 2, Released: 3, Disputed: 4, Ruled: 5, Refunded: 6 } as const;

/** `bookings(id)`. Times are Unix seconds. `disputeId` and `ruling` mean nothing before their status, and 0 is real. */
export type ChainBooking = {
  payer: Hex; seller: Hex; amount: bigint; serviceTime: bigint; acceptDeadline: bigint; complaintWindow: bigint;
  termsHash: Hex; disputeId: bigint; ruling: number; status: number;
};

export type Role = "payer" | "seller" | "both" | "other";
export type Action = "hold" | "accept" | "release" | "cancel" | "report" | "evidence";

/** Milliseconds, as `Date.now()` gives them, to chain seconds. */
export const chainNow = (ms: number) => BigInt(Math.floor(ms / 1000));

const NO_ADDRESS: Hex = `0x${"0".repeat(40)}`;

/** What the screens show for a booking that is stored here and not on chain yet. */
export const unoffered = (b: StoredBooking): ChainBooking => ({
  payer: NO_ADDRESS, seller: b.seller, amount: b.amount, serviceTime: b.serviceTime, acceptDeadline: b.acceptDeadline,
  complaintWindow: b.complaintWindow, termsHash: b.termsHash, disputeId: 0n, ruling: 0, status: STATUS.None,
});

export function role(b: Pick<ChainBooking, "payer" | "seller">, address: string | undefined): Role {
  if (!address) return "other";
  const me = address.toLowerCase();
  const payer = b.payer.toLowerCase() === me;
  const seller = b.seller.toLowerCase() === me;
  return payer && seller ? "both" : payer ? "payer" : seller ? "seller" : "other";
}

const isPayer = (who: Role) => who === "payer" || who === "both";
const isSeller = (who: Role) => who === "seller" || who === "both";
const reportUntil = (b: Pick<ChainBooking, "serviceTime" | "complaintWindow">) => b.serviceTime + b.complaintWindow;

/** What the contract would allow at block time `now`. `evidence` may already be sent: ask `evidenceSent`. */
export function actions(
  b: Pick<ChainBooking, "status" | "serviceTime" | "acceptDeadline" | "complaintWindow">,
  who: Role,
  now: bigint,
): Record<Action, boolean> {
  const offered = b.status === STATUS.Offered;
  const accepted = b.status === STATUS.Accepted;
  return {
    // Anyone may offer an id the contract does not know.
    hold: b.status === STATUS.None && now <= b.acceptDeadline,
    accept: offered && isSeller(who) && now <= b.acceptDeadline,
    cancel: offered && isPayer(who) && now > b.acceptDeadline,
    release: accepted && (isPayer(who) || now > reportUntil(b)),
    report: accepted && isPayer(who) && now <= reportUntil(b),
    evidence: b.status === STATUS.Disputed && isPayer(who),
  };
}

/** Who got the money, or null while the contract still holds it or never did. */
export function shares(b: Pick<ChainBooking, "status" | "ruling" | "amount">): { payer: bigint; seller: bigint } | null {
  const toSeller = { payer: 0n, seller: b.amount };
  const toPayer = { payer: b.amount, seller: 0n };
  if (b.status === STATUS.Released) return toSeller;
  if (b.status === STATUS.Refunded) return toPayer;
  if (b.status !== STATUS.Ruled) return null;
  if (b.ruling === 2) return toPayer;
  // As the contract divides: the odd micro unit goes to the payer.
  if (b.ruling === 3) return { seller: b.amount / 2n, payer: b.amount - b.amount / 2n };
  return toSeller;
}

export function statusWords(b: Pick<ChainBooking, "status" | "ruling" | "acceptDeadline">, who: Role, now: bigint): string {
  const late = now > b.acceptDeadline;
  const paid = isSeller(who) ? "you were paid" : "the seller was paid";
  const refunded = isPayer(who) ? "you were refunded" : "the payer was refunded";
  switch (b.status) {
    case STATUS.None: return late ? "The time to accept has passed" : "Not held yet";
    case STATUS.Offered:
      if (who === "seller") return late ? "You did not answer in time" : "Waiting for you to accept";
      return late ? "The seller did not answer in time" : "Waiting for the seller";
    case STATUS.Accepted: return who === "seller" ? "You accepted" : "Accepted by the seller";
    case STATUS.Released: return isSeller(who) ? "You were paid" : "The seller was paid";
    case STATUS.Disputed: return "In dispute";
    case STATUS.Refunded: return isPayer(who) ? "Refunded to you" : "Refunded to the payer";
    case STATUS.Ruled: return `Ruled: ${b.ruling === 2 ? refunded : b.ruling === 3 ? "split" : paid}`;
    default: return "Unknown status";
  }
}
