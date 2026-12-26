import { randomBytes } from "node:crypto";

import type { Hex, Quote, QuoteRequest, QuoteResponse } from "@ethcm/api";
import { quoteTypedData } from "@ethcm/contracts";
import { concat, keccak256, stringToBytes, toHex } from "viem";
import { generatePrivateKey, type PrivateKeyAccount } from "viem/accounts";

import { isAllowedProxy } from "@/lib/allowlist";
import type { ChainClient } from "@/lib/chain";
import { keyAccount } from "@/lib/chain/settings";
import { ApiException } from "@/lib/errors";
import { parseDecimal } from "@/lib/money";
import { parseQr } from "@/lib/qr";
import { getRate, type Rate, usdcForSatang } from "@/lib/rate";
import type { Store } from "@/lib/store";

const MAX_TOKEN_AMOUNT = 5_000_000n;
const QUOTE_TTL_SECONDS = 120;
export const ORDER_TTL_SECONDS = 7 * 24 * 60 * 60;

/** What the server keeps per quote. No QR payload and no proxy id. */
export type StoredOrder = {
  quote: Quote;
  salt: Hex;
  rate: Rate;
  maskedId: string;
};

export const orderKey = (orderId: Hex) => `order:${orderId}`;

export type QuoteDeps = {
  chain: ChainClient;
  store: Store;
  rate: () => Promise<Rate>;
  /** Unix seconds. */
  now: () => number;
};

const globals = globalThis as typeof globalThis & { ethcmMockSignerKey?: Hex };

// The messages never include the key.
function quoteSigner(mode: ChainClient["mode"]): PrivateKeyAccount {
  let key = process.env.QUOTE_SIGNER_KEY;
  if (!key) {
    if (mode === "live") throw new Error("QUOTE_SIGNER_KEY is required in live mode");
    key = globals.ethcmMockSignerKey ??= generatePrivateKey();
  }
  const account = keyAccount(key);
  if (!account) throw new Error("QUOTE_SIGNER_KEY is not a valid private key");
  return account;
}

function amountInSatang(fromQr: bigint | null, typed: string | undefined): bigint {
  let fromBody: bigint | null = null;
  if (typed !== undefined) {
    fromBody = parseDecimal(typed, 2);
    if (fromBody === null) throw new ApiException("BAD_QR", "invalid THB amount");
  }
  if (fromQr !== null && fromBody !== null && fromQr !== fromBody) {
    throw new ApiException("BAD_QR", "amount differs from the one in the QR");
  }
  const satang = fromQr ?? fromBody;
  if (satang === null) throw new ApiException("BAD_QR", "enter an amount: the QR has none");
  if (satang === 0n) throw new ApiException("BAD_QR", "amount must be above zero");
  return satang;
}

export async function previewQuote({ qrPayload, thbAmount }: Omit<QuoteRequest, "payer">) {
  const qr = parseQr(qrPayload.trim());
  const satang = amountInSatang(qr.satang, thbAmount);
  const rate = await getRate();
  const tokenAmount = usdcForSatang(satang, rate);
  return {
    thbSatang: satang.toString(),
    tokenAmount: tokenAmount.toString(),
    feeMicro: (tokenAmount - usdcForSatang(satang, rate, 0)).toString(),
    rate,
    eligible: isAllowedProxy(qr.proxyId) && tokenAmount <= MAX_TOKEN_AMOUNT,
  };
}

export async function createQuote(
  { chain, store, rate: getRate, now }: QuoteDeps,
  { qrPayload, thbAmount, payer }: QuoteRequest,
): Promise<QuoteResponse> {
  // The parser trims, so the commitment must cover the trimmed string too.
  const payload = qrPayload.trim();
  const qr = parseQr(payload);
  if (!isAllowedProxy(qr.proxyId)) {
    throw new ApiException("NOT_ALLOWED", "this QR is not on the demo allowlist");
  }
  const satang = amountInSatang(qr.satang, thbAmount);

  const rate = await getRate();
  const tokenAmount = usdcForSatang(satang, rate);
  if (tokenAmount > MAX_TOKEN_AMOUNT) {
    throw new ApiException("OVER_CAP", "amount is above the 5 USDC limit");
  }

  const orderId = toHex(randomBytes(32));
  const salt = toHex(randomBytes(32));
  const qrCommitment = keccak256(concat([salt, toHex(stringToBytes(payload))]));
  const expiry = BigInt(now() + QUOTE_TTL_SECONDS);

  const { chainId, contract } = chain.treasury;
  const signature = await quoteSigner(chain.mode).signTypedData(
    quoteTypedData(chainId, contract, {
      orderId,
      payer,
      qrCommitment,
      thbSatang: satang,
      tokenAmount,
      expiry,
    }),
  );

  const quote: Quote = {
    orderId,
    payer,
    qrCommitment,
    thbSatang: satang.toString(),
    tokenAmount: tokenAmount.toString(),
    expiry: expiry.toString(),
  };
  const maskedId = `****${qr.proxyId.slice(-4)}`;

  await store.set(orderKey(orderId), { quote, salt, rate, maskedId } satisfies StoredOrder, {
    ex: ORDER_TTL_SECONDS,
  });

  return { quote, merchant: { maskedId }, rate, signature };
}
