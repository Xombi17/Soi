import type { Move, Place, Step, Story } from "./types.ts";

/** A box or person on the flow chart. */
export type Spot = "traveller" | "price" | "safe" | "payout" | "seller";
export type ArrowId = "ask" | "lock" | "release" | "baht" | "back";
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
};

/** The server is the price box while it quotes and the payout box afterwards. */
const spotOf = (place: Place, step: Step["id"]): Spot =>
  place === "contract" ? "safe" : place === "soi" ? (step === "quote" ? "price" : "payout") : place;

export function viewMoves(step: Step): ViewMove[] {
  return step.moves.map(({ coin, from, to, label, simulated, stops }) => {
    const a = spotOf(from, step.id), b = spotOf(to, step.id);
    return { coin, label, from: a, to: b, legs: WALKS[`${a}>${b}`] ?? [], simulated, stops };
  });
}

export const usedArrows = (story: Story) => new Set(story.steps.flatMap((s) => viewMoves(s).flatMap((m) => m.legs.map((l) => l.arrow))));

const OPENS: Record<Spot, Step["id"][]> = {
  traveller: [], seller: [], price: ["quote"], safe: ["paid"], payout: ["processing"],
};

/** The step a click on a box jumps to, or -1. */
export const stepAt = (story: Story, spot: Spot) => story.steps.findIndex((s) => OPENS[spot].includes(s.id));

const NEXT: Record<Step["id"], string> = {
  quote: "price", paid: "money locked", processing: "shop payout", settled: "Soi is paid", refunded: "money back",
};
export const nextWords = (id: Step["id"]) => `Next: ${NEXT[id]}`;

/** The story named in the address, or the first one. */
export const choiceOf = (choice: string | null) => (choice && ["works", "fails", "live"].includes(choice) ? choice : "works");
