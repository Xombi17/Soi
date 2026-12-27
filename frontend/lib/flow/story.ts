import type { Hex } from "@ethcm/api";
import { ITEMS } from "../bookings.ts";
import { txUrl } from "../live/chain.ts";
import { bookingTxUrl } from "../live/booking/chain.ts";
import { baht } from "../money.ts";
import { BOOKING, ORDER, type BookingRecord, type Entry, type OrderRecord } from "./events.ts";
import type { BookOutcome, Call, FlowId, Move, PayOutcome, Price, Step, Story } from "./types.ts";

export const explorerUrl = (flow: FlowId, hash: Hex) => (flow === "pay" ? txUrl(hash) : bookingTxUrl(hash));

/** Block number to Unix seconds. */
export type Times = ReadonlyMap<bigint, number>;
/** What KlerosCore says about a dispute. `period`: 0 evidence, 1 commit, 2 vote, 3 appeal, 4 execution. */
export type Court = { period: number; ruled: boolean; ruling: number; tied: boolean };

/** Two decimals, without ever showing a real amount as nothing. */
export function usdcText(micro: bigint): string {
  const cents = (micro + 5_000n) / 10_000n;
  if (cents === 0n && micro > 0n) return "less than 0.01 USDC";
  return `${(cents / 100n).toLocaleString("en-US")}.${(cents % 100n).toString().padStart(2, "0")} USDC`;
}
export const bahtText = (satang: bigint) => `${baht(satang, true)} baht`;

const contract = (name: string, by: string): Call => ({ via: "contract", name, by });
const move = (coin: Move["coin"], from: Move["from"], to: Move["to"], label: string): Move => ({ coin, from, to, label });

function quoteStep(satang: bigint, usdc: bigint, real: boolean): Step {
  const price = `${bahtText(satang)} is ${usdcText(usdc)}`;
  return {
    id: "quote", title: "Price", held: 0n,
    say: real ? `The traveller asks Soi for a price: ${price}.` : `The traveller asks Soi for a price: ${price}, fixed for two minutes.`,
    moves: [move("note", "traveller", "soi", `${bahtText(satang)}?`), move("note", "soi", "traveller", usdcText(usdc))],
    marks: { traveller: "active", soi: "active", contract: "idle", seller: "idle" },
    call: { via: "api", name: "POST /api/quote/preview", by: "Traveller's app" },
  };
}

const paidStep = (usdc: bigint): Step => ({
  id: "paid", title: "Paid", held: usdc,
  say: `The traveller pays ${usdcText(usdc)} into the contract. Neither the shop nor Soi can take it yet.`,
  moves: [move("usdc", "traveller", "contract", usdcText(usdc))],
  marks: { traveller: "done", contract: "locked", seller: "idle", soi: "idle" },
  call: contract("payPromptPay", "Traveller's wallet"),
});

const processingStep = (satang: bigint, usdc: bigint, stops: boolean): Step => ({
  id: "processing", title: "Payout", held: usdc,
  say: `The payout record shows ${bahtText(satang)}. No baht reaches the shop.`,
  moves: [{ ...move("baht", "soi", "seller", bahtText(satang)), simulated: true, ...(stops && { stops }) }],
  marks: { traveller: "done", contract: "locked", soi: "active", seller: stops ? "stopped" : "active" },
  call: contract("markProcessing", "Soi's server"),
});

const settledStep = (usdc: bigint): Step => ({
  id: "settled", title: "Settled", held: 0n, stamp: "Settled",
  say: `The payout is recorded, so the contract sends the ${usdcText(usdc)} to Soi. Done.`,
  moves: [move("usdc", "contract", "soi", usdcText(usdc))],
  marks: { traveller: "done", contract: "open", soi: "done", seller: "done" },
  call: contract("recordSettlement", "Soi's server"),
});

const moneyBackStep = (usdc: bigint, afterPayout: boolean, by: string): Step => ({
  id: "refunded", title: "Money back", held: 0n, stamp: "Money back",
  say: afterPayout
    ? `The payout did not arrive, so the contract gives the ${usdcText(usdc)} back.`
    : `The contract gives the ${usdcText(usdc)} back to the traveller.`,
  moves: [move("usdc", "contract", "traveller", usdcText(usdc))],
  marks: { traveller: "done", contract: "open", soi: "idle", seller: afterPayout ? "stopped" : "idle" },
  call: contract("refund", by),
});

/** The app pays shops in tUSD; the payments and bookings replayed from the chain were in USDC. */
const inTusd = (story: Story): Story => {
  const words = (text: string) => text.replaceAll("USDC", "tUSD");
  return { ...story, token: "tUSD", steps: story.steps.map((s) => ({ ...s, say: words(s.say), moves: s.moves.map((m) => ({ ...m, label: words(m.label) })) })) };
};

export function simulatePay(outcome: PayOutcome, { satang, usdc }: Price): Story {
  const fails = outcome === "fails";
  return inTusd({
    key: `sim-pay-${outcome}`, flow: "pay", kind: "simulation", title: `${bahtText(satang)} payment`, satang, usdc, open: false,
    steps: [
      quoteStep(satang, usdc, false),
      paidStep(usdc),
      processingStep(satang, usdc, fails),
      fails ? moneyBackStep(usdc, true, "Traveller's wallet") : settledStep(usdc),
    ],
  });
}

const offeredStep = (amount: bigint, what: string): Step => ({
  id: "offered", title: "Offered", held: amount,
  say: `The traveller puts ${usdcText(amount)} in the contract and asks the host for ${what}.`,
  moves: [move("usdc", "traveller", "contract", usdcText(amount))],
  marks: { traveller: "done", contract: "locked", seller: "active", jurors: "idle" },
  call: contract("offer", "Traveller's wallet"),
});

const acceptedStep = (amount: bigint): Step => ({
  id: "accepted", title: "Accepted", held: amount,
  say: `The host accepts. The ${usdcText(amount)} stays in the contract.`,
  moves: [move("note", "seller", "contract", "Yes")],
  marks: { traveller: "done", contract: "locked", seller: "done", jurors: "idle" },
  call: contract("accept", "Host's wallet"),
});

const releasedStep = (amount: bigint, say: string, by: string): Step => ({
  id: "released", title: "Host paid", held: 0n, stamp: "Host paid", say,
  moves: [move("usdc", "contract", "seller", usdcText(amount))],
  marks: { traveller: "done", contract: "open", seller: "done", jurors: "idle" },
  call: contract("release", by),
});

const disputedStep = (amount: bigint): Step => ({
  id: "disputed", title: "Complaint", held: amount,
  say: "The traveller reports a problem and pays a fee to ask a Kleros court to decide.",
  moves: [move("eth", "traveller", "jurors", "Court fee"), move("note", "traveller", "jurors", "Complaint")],
  marks: { traveller: "active", contract: "locked", seller: "idle", jurors: "active" },
  call: contract("dispute", "Traveller's wallet"),
});

const votingStep = (amount: bigint): Step => ({
  id: "voting", title: "Court vote", held: amount,
  say: "A Kleros court reads the evidence and votes.",
  moves: [],
  marks: { traveller: "idle", contract: "locked", seller: "idle", jurors: "active" },
  call: { via: "court", name: "Kleros court votes", by: "Kleros court" },
});

const appealStep = (amount: bigint): Step => ({
  id: "appeal", title: "Appeal", held: amount,
  say: "The court voted. The result can still be appealed, so no money moves yet.",
  moves: [],
  marks: { traveller: "idle", contract: "locked", seller: "idle", jurors: "active" },
  call: { via: "court", name: "Appeal period", by: "Kleros court" },
});

// Mirrors ProtectedBooking.rule: 0 and 1 pay the seller, an odd micro unit of a split goes to the seller.
function ruledStep(amount: bigint, ruling: number): Step {
  const payer = ruling === 2 ? amount : ruling === 3 ? amount / 2n : 0n;
  const seller = amount - payer;
  const moves = [
    ...(seller > 0n ? [move("usdc", "contract", "seller", usdcText(seller))] : []),
    ...(payer > 0n ? [move("usdc", "contract", "traveller", usdcText(payer))] : []),
  ];
  const say =
    ruling === 2 ? `The court sides with the traveller: the contract gives ${usdcText(payer)} back.`
    : ruling === 3 ? `The court splits it: ${usdcText(seller)} to the host, ${usdcText(payer)} to the traveller.`
    : ruling === 1 ? `The court sides with the host: the contract pays the host ${usdcText(seller)}.`
    : `The court gives no decision, so the contract pays the host ${usdcText(seller)}.`;
  return {
    id: "ruled", title: "Decision", held: 0n, say, moves,
    stamp: ruling === 2 ? "Money back" : ruling === 3 ? "Split" : "Host paid",
    marks: { traveller: payer > 0n ? "done" : "stopped", contract: "open", seller: ruling === 2 ? "stopped" : "done", jurors: "done" },
    call: contract("rule", "Kleros court"),
  };
}

export function simulateBook(outcome: BookOutcome): Story {
  const { amount, name } = ITEMS.scooter;
  const end =
    outcome === "happens"
      ? [releasedStep(amount, `The service went well, so the contract pays the host ${usdcText(amount)}.`, "Traveller's wallet")]
      : [disputedStep(amount), votingStep(amount), ruledStep(amount, outcome === "seller" ? 1 : outcome === "payer" ? 2 : 3)];
  return {
    key: `sim-book-${outcome}`, flow: "book", kind: "simulation", title: name, usdc: amount, open: false,
    steps: [offeredStep(amount, "a service"), acceptedStep(amount), ...end],
  };
}

function stamped(step: Step, e: Entry, times: Times): Step {
  const at = times.get(e.blockNumber);
  return { ...step, tx: e.txHash, ...(at !== undefined && { at }) };
}

export function storyOfOrder(record: OrderRecord, times: Times): Story {
  const { orderId, satang, usdc, history } = record;
  const statuses = history.map((e) => e.status);
  const afterPayout = statuses.includes(ORDER.Processing) && statuses.includes(ORDER.Refunded);
  const by = record.refundedBy?.toLowerCase() === record.payer.toLowerCase() ? "Traveller's wallet" : "Soi's server";
  const steps = history.map((e) => {
    const step =
      e.status === ORDER.Paid ? paidStep(usdc)
      : e.status === ORDER.Processing ? processingStep(satang, usdc, afterPayout)
      : e.status === ORDER.Settled ? settledStep(usdc)
      : moneyBackStep(usdc, afterPayout, by);
    return stamped(step, e, times);
  });
  return {
    key: orderId, flow: "pay", kind: "real", title: `${bahtText(satang)} payment`, satang, usdc,
    steps: [quoteStep(satang, usdc, true), ...steps],
    open: !statuses.includes(ORDER.Settled) && !statuses.includes(ORDER.Refunded),
  };
}

export function storyOfBooking(booking: BookingRecord & { amount: bigint }, court: Court | undefined, times: Times): Story {
  const { bookingId, amount, history, ruling = 0 } = booking;
  const steps: Step[] = [];
  for (const e of history) {
    switch (e.status) {
      case BOOKING.Offered: steps.push(stamped(offeredStep(amount, "a booking"), e, times)); break;
      case BOOKING.Accepted: steps.push(stamped(acceptedStep(amount), e, times)); break;
      // The log does not say who called: the traveller, or anyone once the review time is over.
      case BOOKING.Released: steps.push(stamped(releasedStep(amount, `The contract pays the host ${usdcText(amount)}.`, "A wallet"), e, times)); break;
      case BOOKING.Disputed: steps.push(stamped(disputedStep(amount), e, times)); break;
      case BOOKING.Ruled:
        // A ruling cannot exist without a vote period, seen by this page or not.
        steps.push(votingStep(amount), stamped(ruledStep(amount, ruling), e, times));
        break;
      case BOOKING.Refunded:
        steps.push(stamped({
          id: "refunded", title: "Money back", held: 0n, stamp: "Money back",
          say: `The host did not answer in time, so the traveller takes the ${usdcText(amount)} back.`,
          moves: [move("usdc", "contract", "traveller", usdcText(amount))],
          marks: { traveller: "done", contract: "open", seller: "stopped", jurors: "idle" },
          call: contract("cancel", "Traveller's wallet"),
        }, e, times));
        break;
    }
  }
  const last = history.at(-1)?.status;
  if (last === BOOKING.Disputed && court && court.period >= 1) {
    steps.push(votingStep(amount));
    if (court.period >= 3) steps.push(appealStep(amount));
  }
  return {
    key: bookingId, flow: "book", kind: "real", title: `${usdcText(amount)} booking`, usdc: amount, steps,
    open: last !== BOOKING.Released && last !== BOOKING.Ruled && last !== BOOKING.Refunded,
  };
}
