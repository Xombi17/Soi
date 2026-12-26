import { MAX_USDC_MICRO } from "./config.ts";

/** Mirrors `ProtectedBooking` (spec 3.2). Times are milliseconds here, seconds on chain. */
export type Status = "offered" | "accepted" | "released" | "disputed" | "ruled" | "refunded";
export type Ruling = 0 | 1 | 2 | 3;
export type Actor = "payer" | "other";

export const HOUR_MS = 3_600_000;
export const ACCEPT_MS = 24 * HOUR_MS;
export const COMPLAINT_MS = 24 * HOUR_MS;
export const EVIDENCE_MAX = 500;
export const COURT_FEE = "0.00081 ETH";

export const ITEMS = {
  cooking: { name: "Cooking class", line: "Cook Thai dishes in a local home.", amount: 5_000_000n, unit: "", icon: "pot" },
  scooter: { name: "Scooter rental", line: "Ride around Chiang Mai at your own pace.", amount: 4_500_000n, unit: "per day", icon: "scooter" },
  tour: { name: "Guided tour", line: "Temples and markets with a local guide.", amount: 4_000_000n, unit: "", icon: "hill" },
} as const;
export type ItemId = keyof typeof ITEMS;
export const isItemId = (v: string | null): v is ItemId => v !== null && Object.hasOwn(ITEMS, v);

export type Booking = {
  id: string; itemId: ItemId; amount: bigint; status: Status;
  offeredAt: number; serviceTime: number; acceptDeadline: number; complaintWindow: number;
  /** Demo clock: how far this booking runs ahead of the real one. */
  offset: number;
  acceptedAt?: number; disputedAt?: number; evidence?: string; ruling?: Ruling;
};

export const clock = (b: Booking, now: number) => now + b.offset;
export const reportUntil = (b: Booking) => b.serviceTime + b.complaintWindow;
export const acceptMissed = (b: Booking, now: number) => b.status === "offered" && clock(b, now) > b.acceptDeadline;
export const canReport = (b: Booking, now: number) => b.status === "accepted" && clock(b, now) <= reportUntil(b);

/** Only moves forward, like a block timestamp. */
export const jumpTo = (b: Booking, time: number, now: number): Booking => ({ ...b, offset: Math.max(b.offset, time - now) });

export const acceptBy = (serviceTime: number, now: number) => Math.min(now + ACCEPT_MS, serviceTime);

export function offer(input: { id: string; itemId: ItemId; amount: bigint; serviceTime: number }, now: number): Booking {
  if (input.amount <= 0n || input.amount > MAX_USDC_MICRO) throw new Error("Amount is outside the contract limit");
  if (!(input.serviceTime > now)) throw new Error("The start time must be in the future");
  return { ...input, status: "offered", offeredAt: now, acceptDeadline: acceptBy(input.serviceTime, now), complaintWindow: COMPLAINT_MS, offset: 0 };
}

function need(ok: boolean, why: string) {
  if (!ok) throw new Error(why);
}

export function accept(b: Booking, now: number): Booking {
  need(b.status === "offered", "Only an offered booking can be accepted");
  need(clock(b, now) <= b.acceptDeadline, "The accept deadline has passed");
  return { ...b, status: "accepted", acceptedAt: clock(b, now) };
}

export function cancel(b: Booking, actor: Actor, now: number): Booking {
  need(actor === "payer", "Only the payer can cancel");
  need(b.status === "offered", "Only an offered booking can be cancelled");
  need(clock(b, now) > b.acceptDeadline, "The seller still has time to accept");
  return { ...b, status: "refunded" };
}

export function release(b: Booking, actor: Actor, now: number): Booking {
  need(b.status === "accepted", "Only an accepted booking can be released");
  need(actor === "payer" || clock(b, now) > reportUntil(b), "Only the payer can release before the review time ends");
  return { ...b, status: "released" };
}

export function dispute(b: Booking, actor: Actor, evidence: string, now: number): Booking {
  need(actor === "payer", "Only the payer can report a problem");
  need(b.status === "accepted", "Only an accepted booking can be disputed");
  need(clock(b, now) <= reportUntil(b), "The time to report a problem has ended");
  const text = evidence.trim();
  need(text.length > 0 && text.length <= EVIDENCE_MAX, "Say what happened in 500 characters or fewer");
  return { ...b, status: "disputed", disputedAt: clock(b, now), evidence: text };
}

export function rule(b: Booking, ruling: Ruling): Booking {
  need(b.status === "disputed", "Only a disputed booking can be ruled on");
  need([0, 1, 2, 3].includes(ruling), "Unknown ruling");
  return { ...b, status: "ruled", ruling };
}

/** Who got the money, or null while the contract still holds it. */
export function shares(b: Booking): { payer: bigint; seller: bigint } | null {
  const toSeller = { payer: 0n, seller: b.amount };
  const toPayer = { payer: b.amount, seller: 0n };
  if (b.status === "released") return toSeller;
  if (b.status === "refunded") return toPayer;
  if (b.status !== "ruled") return null;
  if (b.ruling === 2) return toPayer;
  // Splitting rounds down for the payer, so an odd micro unit goes to the seller.
  if (b.ruling === 3) return { payer: b.amount / 2n, seller: b.amount - b.amount / 2n };
  return toSeller;
}

export function statusWords(b: Booking, now: number): string {
  switch (b.status) {
    case "offered": return acceptMissed(b, now) ? "The seller did not answer in time" : "Waiting for the seller";
    case "accepted": return "Accepted by the seller";
    case "disputed": return "In dispute";
    case "released": return "The seller was paid";
    case "refunded": return "Refunded to you";
    case "ruled": return b.ruling === 2 ? "Ruled: you were refunded" : b.ruling === 3 ? "Ruled: split" : "Ruled: the seller was paid";
  }
}

/** The value format of a `datetime-local` input, in local time. */
export function toLocalInput(ms: number): string {
  const d = new Date(ms);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

export function tomorrowAtTen(now: number): number {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  return d.getTime();
}

export const when = (ms: number) =>
  new Date(ms).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
