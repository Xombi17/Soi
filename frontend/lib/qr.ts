import { parsePromptPay } from "@ethcm/qr";

export { crc16 } from "@ethcm/qr";

export const SCENARIOS = {
  ok: "Everything works",
  expire: "Price runs out",
  network: "Wallet is on the wrong network",
  usdc: "Not enough USDC",
  eth: "No ETH for the network fee",
  settle: "Shop payout fails, then refund",
} as const;
export type Scenario = keyof typeof SCENARIOS;

export type QrResult =
  | { kind: "test"; satang: bigint; scenario: Scenario }
  | { kind: "promptpay"; satang: bigint | null }
  | { kind: "unsupported" };

const PREFIX = "PAYFI-TEST";
/** Plain text on purpose: a banking app cannot read this as a payment. */
export const testPayload = (satang: bigint, s: Scenario) => `${PREFIX}|${satang}|${s}`;

/** First check on the phone. The server parses and checks again (spec 3.3). */
export function parseQr(raw: string): QrResult {
  const [p, amount, scenario] = raw.trim().split("|");
  if (p === PREFIX && /^[1-9]\d{0,8}$/.test(amount ?? "") && Object.hasOwn(SCENARIOS, scenario ?? ""))
    return { kind: "test", satang: BigInt(amount), scenario: scenario as Scenario };

  const r = parsePromptPay(raw);
  return r.ok ? { kind: "promptpay", satang: r.amountSatang } : { kind: "unsupported" };
}
