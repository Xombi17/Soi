import type { FlowId, Move, Place, Step, Story } from "./types.ts";

/** A box or person on the flow chart. `price` is the booking box in Protected Booking. */
export type Spot = "traveller" | "price" | "safe" | "payout" | "seller" | "jurors";
export type ArrowId = "ask" | "lock" | "release" | "baht" | "pay" | "problem" | "answer" | "back";
/** One arrow of a walk, `reverse` when it runs against the head. */
export type Leg = { arrow: ArrowId; reverse?: boolean };
export type ViewMove = { coin: Move["coin"]; label: string; from: Spot; to: Spot; legs: Leg[]; simulated?: boolean; stops?: boolean };

const WALKS: Partial<Record<`${Spot}>${Spot}`, Leg[]>> = {
  "traveller>price": [{ arrow: "ask" }],
  "price>traveller": [{ arrow: "ask", reverse: true }],
  "traveller>safe": [{ arrow: "ask" }, { arrow: "lock" }],
  "safe>traveller": [{ arrow: "back" }],
  "safe>payout": [{ arrow: "release" }],
  "payout>seller": [{ arrow: "baht" }],
  "safe>seller": [{ arrow: "pay" }],
  "seller>safe": [{ arrow: "pay", reverse: true }],
  // The fee and the complaint leave the other arrows as the USDC painted them.
  "traveller>jurors": [{ arrow: "problem" }],
  "jurors>safe": [{ arrow: "answer" }],
};

/** The server is the price box while it quotes and the payout box afterwards. */
const spotOf = (place: Place, step: Step["id"]): Spot =>
  place === "contract" ? "safe" : place === "soi" ? (step === "quote" ? "price" : "payout") : place;

export function viewMoves(step: Step): ViewMove[] {
  const moves = step.moves.map(({ coin, from, to, label, simulated, stops }) => {
    const a = spotOf(from, step.id), b = spotOf(to, step.id);
    return { coin, label, from: a, to: b, legs: WALKS[`${a}>${b}`] ?? [], simulated, stops };
  });
  // The jurors' answer comes back before any money moves. It is drawn like the complaint, so its arrow stays filled.
  if (step.id !== "ruled") return moves;
  return [{ coin: "eth" as const, label: "Decided", from: "jurors" as const, to: "safe" as const, legs: WALKS["jurors>safe"]! }, ...moves];
}

export const usedArrows = (story: Story) => new Set(story.steps.flatMap((s) => viewMoves(s).flatMap((m) => m.legs.map((l) => l.arrow))));

/** What holds the eye in a step where nothing travels. */
export const waitingAt = (step: Step): Spot | undefined => (step.id === "voting" || step.id === "appeal" ? "jurors" : undefined);

const OPENS: Record<Spot, Step["id"][]> = {
  traveller: [], seller: [], price: ["quote", "offered"], safe: ["paid", "offered"], payout: ["processing"], jurors: ["disputed", "voting"],
};

/** The step a click on a box jumps to, or -1. */
export function stepAt(story: Story, spot: Spot) {
  // In a booking the offer opens the first box, so the second shows the money once the host has said yes.
  const accepted = story.flow === "book" && spot === "safe" && story.steps.some((s) => s.id === "accepted");
  const ids: Step["id"][] = accepted ? ["accepted"] : OPENS[spot];
  return story.steps.findIndex((s) => ids.includes(s.id));
}

const NEXT: Record<Step["id"], string> = {
  quote: "price", paid: "money locked", processing: "shop payout", settled: "Soi is paid", refunded: "money back",
  offered: "money locked", accepted: "host says yes", released: "host is paid", disputed: "a problem",
  voting: "jurors vote", appeal: "appeal", ruled: "the decision",
};
export const nextWords = (id: Step["id"]) => `Next: ${NEXT[id]}`;

/** The story named in the address, or the first one of the flow. */
export const choiceOf = (flow: FlowId, choice: string | null) => {
  const choices = flow === "pay" ? ["works", "fails", "live"] : ["happens", "seller", "payer", "split", "live"];
  return choice && choices.includes(choice) ? choice : choices[0];
};
