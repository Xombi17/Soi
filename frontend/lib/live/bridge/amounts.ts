export const MIN_AMOUNT = 500_000n;
export const MAX_AMOUNT = 10_000_000n;
/** Circle asking for more than this is not believed. */
export const MAX_FEE = 1_000_000n;

/** `minimumFee` is in basis points and may be fractional. In micro USDC, `forward` is what we offer and `enough` is what Circle advises at least. */
export type Fee = { minimumFee: number; forward: bigint; enough: bigint };

/** Micro USDC. No commas: "0,5" must not be read as 5. */
export function parseUsdc(text: string): bigint | null {
  const m = /^(\d{1,7})(?:\.(\d{0,6}))?$/.exec(text.trim());
  if (!m) return null;
  return BigInt(m[1]) * 1_000_000n + BigInt((m[2] ?? "").padEnd(6, "0"));
}

const BPS_SCALE = 1_000_000;

/** The most Circle may take, which is also what it does take. Its own cut gets a fifth of headroom. */
export function feeFor(amount: bigint, { minimumFee, forward }: Pick<Fee, "minimumFee" | "forward">): bigint {
  const scaled = BigInt(Math.ceil(Math.round(minimumFee * BPS_SCALE * 1000) / 1000));
  const divisor = BigInt(BPS_SCALE) * 10_000n * 10n;
  return forward + (amount * scaled * 12n + divisor - 1n) / divisor;
}

/** The fee moves a little all the time: one already shown is good while it still covers what Circle advises now. */
export const stillCovers = (shown: bigint, amount: bigint, now: Fee): boolean =>
  shown >= feeFor(amount, { minimumFee: now.minimumFee, forward: now.enough });

export type AmountProblem = "low" | "fee" | "high" | "balance";

export function amountProblem(amount: bigint, fee: bigint, balance: bigint): AmountProblem | undefined {
  if (amount < MIN_AMOUNT) return "low";
  if (amount > MAX_AMOUNT) return "high";
  if (amount <= 2n * fee) return "fee";
  if (amount > balance) return "balance";
  return undefined;
}
