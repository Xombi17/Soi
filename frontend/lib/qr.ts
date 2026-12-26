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

export function crc16(s: string): string {
  let c = 0xffff;
  for (const b of new TextEncoder().encode(s)) {
    c ^= b << 8;
    for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c.toString(16).toUpperCase().padStart(4, "0");
}

function tlv(s: string): Map<string, string> | null {
  const out = new Map<string, string>();
  for (let i = 0; i < s.length; ) {
    const len = Number(s.slice(i + 2, i + 4));
    const end = i + 4 + len;
    if (!/^\d{4}$/.test(s.slice(i, i + 4)) || end > s.length) return null;
    out.set(s.slice(i, i + 2), s.slice(i + 4, end));
    i = end;
  }
  return out;
}

/** First check on the phone. The server parses and checks again (spec section 5). */
export function parseQr(raw: string): QrResult {
  const text = raw.trim();
  const [p, amount, scenario] = text.split("|");
  if (p === PREFIX && /^[1-9]\d{0,8}$/.test(amount ?? "") && Object.hasOwn(SCENARIOS, scenario ?? ""))
    return { kind: "test", satang: BigInt(amount), scenario: scenario as Scenario };

  const f = tlv(text);
  if (!f || f.get("63")?.toUpperCase() !== crc16(text.slice(0, -4))) return { kind: "unsupported" };
  const merchant = tlv(f.get("29") ?? "");
  if (merchant?.get("00") !== "A000000677010111" || f.get("53") !== "764") return { kind: "unsupported" };
  const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(f.get("54") ?? "");
  return { kind: "promptpay", satang: m ? BigInt(m[1]) * 100n + BigInt((m[2] ?? "").padEnd(2, "0")) : null };
}
