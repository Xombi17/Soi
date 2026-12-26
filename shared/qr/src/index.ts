export type PromptPayTarget = { type: "phone" | "nationalId" | "ewallet"; value: string };
export type BadQrReason = "format" | "crc" | "not-promptpay" | "currency" | "amount";
export type PromptPayResult =
  | { ok: true; target: PromptPayTarget; maskedId: string; amountSatang: bigint | null; dynamic: boolean }
  | { ok: false; code: "BAD_QR"; reason: BadQrReason };

const MAX_LENGTH = 512;
const PROMPTPAY_AID = "A000000677010111";
const PAYEE_TAGS = [
  { tag: "01", type: "phone", length: 13 },
  { tag: "02", type: "nationalId", length: 13 },
  { tag: "03", type: "ewallet", length: 15 },
] as const;

export function crc16(s: string): string {
  let c = 0xffff;
  for (const b of new TextEncoder().encode(s)) {
    c ^= b << 8;
    for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c.toString(16).toUpperCase().padStart(4, "0");
}

// Strict on purpose: if duplicates or leftovers were tolerated, two parsers could read different payees.
function tlv(s: string): Map<string, string> | null {
  const out = new Map<string, string>();
  for (let i = 0; i < s.length; ) {
    const head = s.slice(i, i + 4);
    if (!/^\d{4}$/.test(head)) return null;
    const tag = head.slice(0, 2);
    const end = i + 4 + Number(head.slice(2));
    if (end > s.length || out.has(tag)) return null;
    out.set(tag, s.slice(i + 4, end));
    i = end;
  }
  return out;
}

const bad = (reason: BadQrReason): PromptPayResult => ({ ok: false, code: "BAD_QR", reason });

export function parsePromptPay(payload: string): PromptPayResult {
  if (typeof payload !== "string" || payload.length > MAX_LENGTH) return bad("format");
  const text = payload.trim();
  if (!text) return bad("format");

  const fields = tlv(text);
  if (!fields) return bad("format");
  const checksum = fields.get("63");
  if (checksum?.length !== 4 || [...fields.keys()].at(-1) !== "63") return bad("format");
  if (checksum.toUpperCase() !== crc16(text.slice(0, -4))) return bad("crc");

  const template = fields.get("29");
  if (fields.has("30") || template === undefined) return bad("not-promptpay");
  const merchant = tlv(template);
  if (!merchant) return bad("format");

  const payees = PAYEE_TAGS.filter((p) => merchant.has(p.tag));
  // An unknown sub-tag may name a second payee (04 looks like a bank account), so only the AID and one id may be here.
  if (merchant.get("00") !== PROMPTPAY_AID || payees.length !== 1 || merchant.size !== 2) return bad("not-promptpay");
  const [{ tag, type, length }] = payees;
  const value = merchant.get(tag)!;
  if (value.length !== length || !/^\d+$/.test(value)) return bad("not-promptpay");

  if (fields.has("58") && fields.get("58") !== "TH") return bad("not-promptpay");
  if (fields.get("53") !== "764") return bad("currency");

  const amount = fields.get("54");
  let amountSatang: bigint | null = null;
  if (amount !== undefined) {
    const m = amount.length <= 13 ? /^(\d+)(?:\.(\d{1,2}))?$/.exec(amount) : null;
    if (!m) return bad("amount");
    amountSatang = BigInt(m[1]) * 100n + BigInt((m[2] ?? "").padEnd(2, "0"));
    if (amountSatang === 0n) return bad("amount");
  }

  return {
    ok: true,
    target: { type, value },
    maskedId: `****${value.slice(-4)}`,
    amountSatang,
    dynamic: fields.get("01") === "12",
  };
}
