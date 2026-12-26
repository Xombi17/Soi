// The seller's side of a booking: read it on chain, apply the rules, accept or refuse. Every step
// is safe to repeat: the chain says what already happened, and one lock covers every send.
import { randomUUID } from "node:crypto";

import type { BookingStatus, Hex } from "@ethcm/api";
import { zeroAddress } from "viem";

import { loadBooking, RETENTION_SECONDS } from "@/lib/booking";
import type { BookingClient, ChainOffer } from "@/lib/chain";
import { chainError } from "@/lib/chain/settings";
import { ApiException, describeError } from "@/lib/errors";
import type { Store } from "@/lib/store";

import { judge } from "./rules";
import type { SellerAnswer, SellerCheck } from "./types";
import type { SellerWallet } from "./wallet";

/** Longer than the route's maxDuration, so no send outlives its lock. */
export const LOCK_SECONDS = 90;
// One lock for every booking: two sends at once would also take the same nonce.
const LOCK_KEY = "seller:lock";
const VISIBLE_WAIT_MS = 10_000;
const VISIBLE_POLL_MS = 500;

const ACCEPTED: readonly BookingStatus[] = ["accepted", "released", "disputed", "ruled"];

export type SellerDeps = {
  booking: Pick<BookingClient, "getOffer">;
  wallet: SellerWallet;
  store: Store;
};

const answerKey = (id: Hex) => `booking:${id}:seller`;

async function remember(store: Store, id: Hex, answer: SellerAnswer): Promise<SellerAnswer> {
  await store.set(answerKey(id), answer, { ex: RETENTION_SECONDS });
  return answer;
}

export async function sellerAnswer(store: Store, bookingId: string): Promise<SellerAnswer> {
  const { id } = await loadBooking(store, bookingId);
  const answer = await store.get<SellerAnswer>(answerKey(id));
  if (!answer) throw new ApiException("TX_NOT_FOUND", "the seller agent has not answered yet");
  return answer;
}

export async function askSeller(deps: SellerDeps, bookingId: string): Promise<SellerAnswer> {
  const { booking, wallet, store } = deps;
  const { id, terms } = await loadBooking(store, bookingId);
  const stored = () => store.get<SellerAnswer>(answerKey(id));

  /** A final answer, or the passed checks of an offer that is waiting for accept. */
  async function look(): Promise<{ answer: SellerAnswer } | { checks: SellerCheck[] }> {
    const last = await stored();
    if (last?.decision === "accepted") return { answer: last };

    const offer: ChainOffer = await booking.getOffer(id);
    const seller = offer.seller === zeroAddress ? wallet.address : offer.seller;
    if (offer.status === "none") {
      return { answer: { decision: "waiting", seller, checks: [] } };
    }
    if (ACCEPTED.includes(offer.status)) {
      return { answer: await remember(store, id, { decision: "accepted", seller, checks: [] }) };
    }
    const checks =
      offer.status === "offered"
        ? judge(id, terms, offer, wallet.address)
        : [
            {
              name: "booking" as const,
              ok: false,
              note: "The payer has already cancelled this booking",
            },
          ];
    if (checks.every((check) => check.ok)) return { checks };
    return { answer: await remember(store, id, { decision: "refused", seller, checks }) };
  }

  const first = await look();
  if ("answer" in first) return first.answer;

  const token = randomUUID();
  const taken = await store.set(LOCK_KEY, token, { nx: true, ex: LOCK_SECONDS });
  // The Redis client retries, so the write can land and its reply be lost: the retry then says no.
  if (!taken && (await store.get<string>(LOCK_KEY)) !== token) {
    return { decision: "waiting", seller: wallet.address, checks: first.checks };
  }

  // Kept while a tx may still be unmined, so that no second one follows it.
  let release = true;
  try {
    // Again: another request may have answered between the first look and the lock.
    const second = await look();
    if ("answer" in second) return second.answer;
    const { checks } = second;

    const sent = await wallet.accept(id);
    release = sent.outcome !== "pending" && sent.outcome !== "unknown";
    if (sent.error) console.error(describeError(sent.error));

    const mayLand = sent.outcome !== "unsent" && sent.outcome !== "reverted";
    if (await becomesAccepted(booking, id, mayLand ? VISIBLE_WAIT_MS : 0)) {
      release = true;
      return await remember(store, id, {
        decision: "accepted",
        seller: wallet.address,
        checks,
        // A reverted tx is not the one that accepted.
        ...("hash" in sent && sent.outcome !== "reverted" && { txHash: sent.hash }),
      });
    }
    if ("hash" in sent && sent.outcome !== "reverted") {
      return { decision: "waiting", seller: wallet.address, checks, txHash: sent.hash };
    }
    throw chainError("the seller agent could not accept the booking");
  } finally {
    // The lock expires by itself, so failing to release it must not replace the outcome.
    if (release) await store.releaseLock(LOCK_KEY, token).catch(() => {});
  }
}

// The receipt and this read can come from different nodes, and a lost reply leaves only the chain.
async function becomesAccepted(
  booking: SellerDeps["booking"],
  id: Hex,
  waitMs: number,
): Promise<boolean> {
  const deadline = Date.now() + waitMs;
  for (;;) {
    try {
      if (ACCEPTED.includes((await booking.getOffer(id)).status)) return true;
    } catch (e) {
      console.error(describeError(e));
    }
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, VISIBLE_POLL_MS));
  }
}
