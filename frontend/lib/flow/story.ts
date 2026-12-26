import type { Hex } from "@ethcm/api";
import { txUrl } from "../live/chain.ts";
import { baht } from "../money.ts";
import { ORDER, type Entry, type OrderRecord } from "./events.ts";
import type { Call, Move, PayOutcome, Price, Step, Story } from "./types.ts";

/** Block number to Unix seconds. */
export type Times = ReadonlyMap<bigint, number>;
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

export function simulatePay(outcome: PayOutcome, { satang, usdc }: Price): Story {
  const fails = outcome === "fails";
  return {
    key: `sim-pay-${outcome}`, kind: "simulation", title: `${bahtText(satang)} payment`, satang, usdc, open: false,
    steps: [
      quoteStep(satang, usdc, false),
      paidStep(usdc),
      processingStep(satang, usdc, fails),
      fails ? moneyBackStep(usdc, true, "Traveller's wallet") : settledStep(usdc),
    ],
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
    key: orderId, kind: "real", title: `${bahtText(satang)} payment`, satang, usdc,
    steps: [quoteStep(satang, usdc, true), ...steps],
    open: !statuses.includes(ORDER.Settled) && !statuses.includes(ORDER.Refunded),
  };
}
