import { crc16, parsePromptPay } from "@ethcm/qr";

export { crc16 } from "@ethcm/qr";

export const SCENARIOS = {
  ok: "Everything works",
  expire: "Price runs out",
  network: "Wallet is on the wrong network",
  usdc: "Not enough tUSD",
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

const field = (tag: string, value: string) => `${tag}${String(value.length).padStart(2, "0")}${value}`;

/** The team's demo shop, a fake number on the server's allowlist. `null` leaves the amount to the payer. */
export function demoPayload(satang: bigint | null): string {
  const body =
    field("00", "01") +
    field("01", "11") +
    field("29", field("00", "A000000677010111") + field("01", "0066000000000")) +
    field("58", "TH") +
    field("53", "764") +
    (satang === null ? "" : field("54", `${satang / 100n}.${String(satang % 100n).padStart(2, "0")}`)) +
    "6304";
  return body + crc16(body);
}

/** First check on the phone. The server parses and checks again (spec 3.3). */
export function parseQr(raw: string): QrResult {
  const [p, amount, scenario] = raw.trim().split("|");
  if (p === PREFIX && /^[1-9]\d{0,8}$/.test(amount ?? "") && Object.hasOwn(SCENARIOS, scenario ?? ""))
    return { kind: "test", satang: BigInt(amount), scenario: scenario as Scenario };

  const r = parsePromptPay(raw);
  return r.ok ? { kind: "promptpay", satang: r.amountSatang } : { kind: "unsupported" };
}
