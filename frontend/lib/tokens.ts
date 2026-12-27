/** Sample tokens at fixed demo prices. The contracts only take tUSD, so anything else is swapped to tUSD first. */
export type TokenId = "tUSD" | "USDT" | "DAI" | "ETH";
export type Token = {
  id: TokenId; name: string; decimals: number;
  /** Demo price of one whole token, in micro-tUSD. */
  priceMicro: bigint;
  /** Starting demo balance, in base units. */
  balance: bigint;
};

export const TOKENS: Record<TokenId, Token> = {
  tUSD: { id: "tUSD", name: "Test USD", decimals: 6, priceMicro: 1_000_000n, balance: 12_400_000n },
  USDT: { id: "USDT", name: "Tether", decimals: 6, priceMicro: 1_000_000n, balance: 25_000_000n },
  DAI: { id: "DAI", name: "Dai", decimals: 18, priceMicro: 1_000_000n, balance: 18_000_000_000_000_000_000n },
  ETH: { id: "ETH", name: "Ether", decimals: 18, priceMicro: 1_557_000_000n, balance: 12_000_000_000_000_000n },
};
export const TOKEN_IDS = Object.keys(TOKENS) as TokenId[];

/** Base units needed to get this much tUSD. Rounds up, so the tUSD amount is always covered. */
export function tokensFor(usdcMicro: bigint, id: TokenId): bigint {
  const { decimals, priceMicro } = TOKENS[id];
  return (usdcMicro * 10n ** BigInt(decimals) + priceMicro - 1n) / priceMicro;
}

export const canCover = (balance: bigint, usdcMicro: bigint, id: TokenId) => balance >= tokensFor(usdcMicro, id);

/** Balances round down. Pass `up` for an amount to be paid, so it is never shown as less than the charge. */
export function format(amount: bigint, id: TokenId, up = false): string {
  const shown = id === "ETH" ? 5 : 2;
  const unit = 10n ** BigInt(TOKENS[id].decimals - shown);
  const digits = ((amount + (up ? unit - 1n : 0n)) / unit).toString().padStart(shown + 1, "0");
  return `${BigInt(digits.slice(0, -shown)).toLocaleString("en-US")}.${digits.slice(-shown)}`;
}

/** What paying this much tUSD with a token costs, as words: "0.00298 ETH". */
export const payLabel = (usdcMicro: bigint, id: TokenId) => `${format(tokensFor(usdcMicro, id), id, true)} ${id}`;
