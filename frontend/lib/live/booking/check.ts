import { encodeFunctionData, keccak256, parseEther, stringToBytes } from "viem";
import type { BookingResponse, DisputeResponse, Hex } from "@ethcm/api";
import { ITEMS, type ItemId } from "../../bookings.ts";
import { disputeCall, type Call } from "./calls.ts";

export const MAX_FEE = parseEther("0.002");

/** A booking id from a link or storage, lower-cased as the API keys it. */
export const toBookingId = (v: unknown): Hex | undefined =>
  typeof v === "string" && /^0x[0-9a-fA-F]{64}$/.test(v) ? (v.toLowerCase() as Hex) : undefined;

// Filed straight on the contract, so our API has no terms for it. The words are the payer's claim on chain.
export const ITEM_WITHOUT_TERMS: Partial<Record<Hex, string>> = {
  "0x2685f9ab4549993360daefe70ed8f51fec5e8fa509d0cd16da55175b3321266d": "Chiang Mai booking",
};

export type CreatedBooking = { id: Hex; termsHash: Hex; serviceTime: bigint; acceptDeadline: bigint; complaintWindow: bigint };

function need(ok: boolean, why: string): asserts ok {
  if (!ok) throw new Error(why);
}
const isSeconds = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

/** Throws unless the API's new booking is well formed and for the time that was asked. */
export function checkCreated(response: BookingResponse, asked: { serviceTime: number }): CreatedBooking {
  const { serviceTime, acceptDeadline, complaintWindow } = response;
  const id = toBookingId(response.bookingId);
  const termsHash = toBookingId(response.termsHash);
  need(!!id && !!termsHash, "The server sent a bad id");
  need(serviceTime === asked.serviceTime, "The server changed the service time");
  need(isSeconds(serviceTime) && isSeconds(acceptDeadline) && isSeconds(complaintWindow), "The server sent bad times");
  need(acceptDeadline <= serviceTime, "The accept deadline is after the service time");
  return { id, termsHash, serviceTime: BigInt(serviceTime), acceptDeadline: BigInt(acceptDeadline), complaintWindow: BigInt(complaintWindow) };
}

export const termsMatch = (text: string, termsHash: Hex): boolean => keccak256(stringToBytes(text)) === termsHash.toLowerCase();

/** The terms' `Item:` line. Trust it only after `termsMatch`. */
export const itemOf = (terms: string): string | undefined => /^Item: (.+)$/m.exec(terms)?.[1];

/** Whether the terms, which jurors read, say what we are about to pay. Each line once, as the server writes it. */
export function termsSay(text: string, { id, item, seller, amount }: { id: Hex; item: string; seller: Hex; amount: bigint }): boolean {
  const lines = text.split("\n");
  const only = (label: string, value: string, anyCase = false) => {
    const found = lines.filter((line) => line.startsWith(`${label}: `));
    const said = found[0]?.slice(label.length + 2);
    return found.length === 1 && (anyCase ? said?.toLowerCase() === value.toLowerCase() : said === value);
  };
  const usdc = `${amount / 1_000_000n}.${String(amount % 1_000_000n).padStart(6, "0")} tUSD`;
  return only("Booking id", id, true) && only("Item", item) && only("Seller", seller, true) && only("Amount", usdc);
}

/** One of our listings, when the item text is its id or name. */
export const itemIdOf = (item: string): ItemId | undefined =>
  (Object.keys(ITEMS) as ItemId[]).find((id) => id === item || ITEMS[id].name === item);

/** The call to sign, built here. Throws unless the server's transaction says exactly the same. */
export function checkDispute(tx: DisputeResponse["tx"], { id, evidenceUri, fee }: { id: Hex; evidenceUri: string; fee: bigint }): Call {
  const call = disputeCall(id, evidenceUri, fee);
  need(fee <= MAX_FEE, "The court fee is higher than expected");
  need(tx.chainId === call.chainId, "The dispute is for another network");
  need(tx.to.toLowerCase() === call.address.toLowerCase(), "The dispute goes to another contract");
  need(tx.data.toLowerCase() === encodeFunctionData({ abi: call.abi, functionName: call.functionName, args: call.args }), "The dispute data does not match");
  need(/^\d{1,30}$/.test(tx.value) && BigInt(tx.value) === fee, "The dispute fee does not match the court's");
  return call;
}
