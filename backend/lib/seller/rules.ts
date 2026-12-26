// What the seller agent accepts. Rules in code, no AI model.
import type { Hex } from "@ethcm/api";
import { isAddressEqual, keccak256, stringToBytes } from "viem";

import { writeTerms } from "@/lib/booking";
import type { ChainOffer } from "@/lib/chain";
import { formatDecimal } from "@/lib/money";

import type { SellerCheck } from "./types";

/** USDC 6-decimal units. */
const PRICES = new Map<string, bigint>([
  ["Cooking class", 5_000_000n],
  ["Scooter rental", 4_500_000n],
  ["Guided tour", 4_000_000n],
  ["Testnet demo: Doi Suthep sunrise tour", 1_000_000n],
]);
const MIN_ACCEPT_SECONDS = 30n;
const MAX_WINDOW_SECONDS = 7n * 24n * 60n * 60n;

const usdc = (amount: bigint) =>
  `${formatDecimal(amount, 6).replace(/\.000000$/, "").replace(/(\.\d\d\d*?)0+$/, "$1")} USDC`;

const itemOf = (terms: string) =>
  terms
    .split("\n")
    .find((line) => line.startsWith("Item: "))
    ?.slice("Item: ".length) ?? "";

// The payer chooses every number of an offer, the hash included. So the terms rebuilt from the
// chain must be the stored ones, and the chain must carry their hash.
function matchesTerms(id: Hex, terms: string, offer: ChainOffer): boolean {
  let rebuilt: string;
  try {
    rebuilt = writeTerms({
      bookingId: id,
      itemRef: itemOf(terms),
      seller: offer.seller,
      amount: offer.amount,
      serviceTime: Number(offer.serviceTime),
      acceptDeadline: Number(offer.acceptDeadline),
      complaintWindow: Number(offer.complaintWindow),
    });
  } catch {
    // A time too large to be a date.
    return false;
  }
  return rebuilt === terms && keccak256(stringToBytes(rebuilt)) === offer.termsHash;
}

export function judge(id: Hex, terms: string, offer: ChainOffer, agent: Hex): SellerCheck[] {
  const price = PRICES.get(itemOf(terms));
  const check = (name: SellerCheck["name"], ok: boolean, yes: string, no: string) => ({
    name,
    ok,
    note: ok ? yes : no,
  });
  return [
    check(
      "terms",
      matchesTerms(id, terms, offer),
      "The booking on chain matches its written terms",
      "The booking on chain does not match its written terms",
    ),
    check(
      "seller",
      isAddressEqual(offer.seller, agent),
      "The booking is made out to this seller",
      "The booking is made out to another seller",
    ),
    check(
      "price",
      price !== undefined && offer.amount >= price,
      `The price is right: ${usdc(offer.amount)}`,
      price === undefined
        ? "This seller does not offer this item"
        : `The price is ${usdc(price)}, but the booking pays ${usdc(offer.amount)}`,
    ),
    check(
      "deadline",
      offer.acceptDeadline - offer.chainTime >= MIN_ACCEPT_SECONDS,
      "There is still time to accept",
      "The accept deadline has passed or is less than 30 seconds away",
    ),
    check(
      "complaint window",
      offer.complaintWindow <= MAX_WINDOW_SECONDS,
      "The complaint window is 7 days or less",
      "The complaint window is longer than 7 days",
    ),
  ];
}
