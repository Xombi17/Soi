import { amountProblem } from "./amounts.ts";

/** Less test ETH than this cannot pay the source network's fee. */
export const MIN_ETH = 100_000_000_000_000n;

export type StepInput = {
  /** A transaction is being checked, signed or mined. */
  busy: boolean;
  /** The wallet has finished reconnecting. */
  ready: boolean;
  connected: boolean;
  rightChain: boolean;
  /** Null when the field is empty or cannot be read as an amount. */
  amount: bigint | null;
  /** A balance or the allowance could not be read. */
  readFailed: boolean;
  fee?: bigint;
  feeFailed: boolean;
  usdc?: bigint;
  eth?: bigint;
  /** Undefined until the allowance has been read. */
  allowed?: boolean;
};

/** What the one main button on Move USDC says and does. */
export type Step =
  | "busy" | "starting" | "connect" | "amount" | "switch" | "reread" | "refee"
  | "reading" | "short" | "change" | "gas" | "allow" | "move";

export function nextStep(x: StepInput): Step {
  if (x.busy) return "busy";
  if (!x.ready) return "starting";
  if (!x.connected) return "connect";
  if (x.amount === null) return "amount";
  if (!x.rightChain) return "switch";
  if (x.readFailed) return "reread";
  if (x.fee === undefined) return x.feeFailed ? "refee" : "reading";
  if (x.usdc === undefined) return "reading";
  const problem = amountProblem(x.amount, x.fee, x.usdc);
  if (problem) return problem === "balance" ? "short" : "change";
  if (x.eth === undefined) return "reading";
  if (x.eth < MIN_ETH) return "gas";
  if (x.allowed === undefined) return "reading";
  return x.allowed ? "move" : "allow";
}
