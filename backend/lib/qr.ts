// The rest of the backend reads QR codes only through parseQr, so ApiException stays on this side
// of the shared parser.
import { type BadQrReason, parsePromptPay } from "@ethcm/qr";

import { ApiException } from "@/lib/errors";

export type ParsedQr = {
  proxyId: string;
  /** null when the QR carries no amount. */
  satang: bigint | null;
};

// Fixed text: the payload and the proxy id must not reach a response or a log.
const MESSAGES: Record<BadQrReason, string> = {
  format: "malformed QR",
  crc: "QR checksum does not match",
  "not-promptpay": "not a PromptPay credit transfer QR",
  currency: "QR currency is not THB",
  amount: "invalid amount in QR",
};

export function parseQr(payload: string): ParsedQr {
  const result = parsePromptPay(payload);
  if (!result.ok) throw new ApiException("BAD_QR", MESSAGES[result.reason]);
  return { proxyId: result.target.value, satang: result.amountSatang };
}
