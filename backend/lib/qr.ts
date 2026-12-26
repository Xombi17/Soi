// STUB until Shreysh's @ethcm/qr is merged. parseQr is the only thing the rest of the
// backend may import from here, so the swap stays inside this file.
import { ApiException } from "@/lib/errors";

export type ParsedQr = {
  proxyId: string;
  /** null when the QR carries no amount. */
  satang: bigint | null;
};

const PROMPTPAY_AID = "A000000677010111";
const THB = "764";

function reject(reason: string): never {
  throw new ApiException("BAD_QR", reason);
}

// CRC-16/CCITT-FALSE
function crc16(data: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(data)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function readTlv(data: string): Map<string, string> {
  const fields = new Map<string, string>();
  let i = 0;
  while (i < data.length) {
    const header = data.slice(i, i + 4);
    if (!/^\d{4}$/.test(header)) reject("malformed QR field");
    const tag = header.slice(0, 2);
    const end = i + 4 + Number(header.slice(2));
    if (end > data.length || fields.has(tag)) reject("malformed QR field");
    fields.set(tag, data.slice(i + 4, end));
    i = end;
  }
  return fields;
}

function toSatang(amount: string): bigint {
  const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(amount);
  if (!match) reject("invalid amount in QR");
  const [, baht, fraction = ""] = match;
  return BigInt(baht!) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function parseQr(payload: string): ParsedQr {
  if (!payload.startsWith("000201")) reject("not an EMVCo QR");

  const crc = payload.slice(-4);
  if (payload.slice(-8, -4) !== "6304" || crc16(payload.slice(0, -4)) !== crc.toUpperCase()) {
    reject("QR checksum does not match");
  }

  const fields = readTlv(payload);
  if (fields.get("63") !== crc) reject("malformed QR field");

  const account = readTlv(fields.get("29") ?? reject("not a PromptPay credit transfer QR"));
  if (account.get("00") !== PROMPTPAY_AID) reject("not a PromptPay credit transfer QR");
  // Mobile number, national/tax id or e-wallet id.
  const proxyId = account.get("01") || account.get("02") || account.get("03");
  if (!proxyId) reject("QR names no PromptPay recipient");

  if (fields.get("53") !== THB) reject("QR currency is not THB");

  const amount = fields.get("54");
  return { proxyId, satang: amount === undefined ? null : toSatang(amount) };
}
