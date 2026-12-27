import type { Hex } from "@ethcm/api";

export type FlowId = "pay" | "book";

/** Who and what stands on the stage. `soi` is only in Quick Pay, `jurors` only in Protected Booking. */
export type Place = "traveller" | "contract" | "seller" | "soi" | "jurors";

export type Move = {
  /** `note` is a message, not money: a price, a yes, a report. */
  coin: "usdc" | "baht" | "eth" | "note";
  from: Place;
  to: Place;
  /** What the coin says while it travels, for example "1.78 USDC". */
  label: string;
  /** The baht payout is always simulated, also in a real payment. */
  simulated?: boolean;
  /** It stops half way and does not arrive. */
  stops?: boolean;
};

export type Mark = "idle" | "active" | "locked" | "open" | "done" | "stopped";

/** What the software does in a step. `api` is our server, `contract` a transaction, `court` a read from Kleros. */
export type Call = { via: "api" | "contract" | "court"; name: string; by: string };

export type Step = {
  id: "quote" | "paid" | "processing" | "settled" | "refunded" | "offered" | "accepted" | "released" | "disputed" | "voting" | "appeal" | "ruled";
  /** One or two words for the step strip. */
  title: string;
  /** One plain sentence for the jury. */
  say: string;
  /** Played one after another. */
  moves: Move[];
  /** USDC micro-units in the contract once the step is over. */
  held: bigint;
  marks: Partial<Record<Place, Mark>>;
  stamp?: string;
  call?: Call;
  /** Real steps only. */
  tx?: Hex;
  /** Unix seconds, real steps only, when known. */
  at?: number;
};

export type Story = {
  /** Stable for one record, so a new step of the same record is recognised. */
  key: string;
  flow: FlowId;
  kind: "real" | "simulation";
  /** Set when the money is not USDC. */
  token?: "tUSD";
  title: string;
  satang?: bigint;
  usdc: bigint;
  steps: Step[];
  /** More steps can still follow. */
  open: boolean;
};

export type Price = { satang: bigint; usdc: bigint; thbPerUsdc: string; real: boolean };

export type PayOutcome = "works" | "fails";
export type BookOutcome = "happens" | "seller" | "payer" | "split";

/** `stale`: it worked before and no longer does; the last stories stay. `down`: it never worked. */
export type FeedState = "connecting" | "live" | "polling" | "stale" | "down";

export type Block = { number: bigint; /** Our contract emitted something in it. */ ours: boolean };

/** One real request, for the strip that shows what the page is doing. */
export type Wire = { id: number; name: string; host: string; ms?: number; detail?: string; ok: boolean; /** Date.now() when it was answered. */ at: number };

export type Feed = {
  state: FeedState;
  head?: bigint;
  /** Date.now() when the newest block arrived. */
  headAt?: number;
  /** USDC micro-units the real contract holds at this moment, for all its records together. */
  inContract?: bigint;
  /** Newest last, at most 60. */
  blocks: Block[];
  /** Newest first. */
  stories: Story[];
  /** Newest last, at most 6. */
  wires: Wire[];
  /** The story that just got a step nobody had seen, while the page was open. */
  fresh?: { key: string; step: number };
  lastOk?: number;
};
