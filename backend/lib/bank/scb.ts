import { randomUUID } from "node:crypto";

import { ApiException } from "@/lib/errors";
import { formatDecimal, parseDecimal } from "@/lib/money";

import type {
  BankHealth,
  BankRail,
  PayoutRequest,
  PayoutResult,
  SlipVerification,
  SlipVerificationRequest,
} from "./types";

const TIMEOUT_MS = 8_000;
const TOKEN_MARGIN_SECONDS = 60;

export type ScbConfig = {
  baseUrl: string;
  apiKey?: string;
  apiSecret?: string;
  fetch?: typeof fetch;
};

type TokenResponse = {
  status?: { code?: unknown; description?: unknown };
  data?: { accessToken?: unknown; expiresIn?: unknown };
};

type SlipResponse = {
  status?: { code?: unknown; description?: unknown };
  data?: {
    transRef?: unknown;
    transactionId?: unknown;
    sendingBank?: unknown;
    amount?: unknown;
    currencyCode?: unknown;
    transactionDateandTime?: unknown;
    transDate?: unknown;
    transTime?: unknown;
    sender?: { name?: unknown; displayName?: unknown };
    receiver?: { name?: unknown; displayName?: unknown };
    payerName?: unknown;
    payeeName?: unknown;
  } | null;
};

const asString = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

const requestId = () => randomUUID().replace(/-/g, "");

function fail(message: string, cause?: unknown): never {
  throw new ApiException("CHAIN_ERROR", message, 502, cause === undefined ? undefined : { cause });
}

export function createScbRail(config: ScbConfig): BankRail {
  const baseUrl = config.baseUrl.replace(/\/+$/, "");
  const doFetch = config.fetch ?? fetch;
  const apiKey = config.apiKey?.trim() || undefined;
  const apiSecret = config.apiSecret?.trim() || undefined;
  let cached: { token: string; expiresAt: number } | null = null;

  function missingCredentials(): boolean {
    return !apiKey || !apiSecret;
  }

  async function token(): Promise<{ token: string; expiresIn: number }> {
    if (missingCredentials()) {
      fail("SCB sandbox credentials are not configured: set SCB_API_KEY and SCB_API_SECRET");
    }
    if (cached && Date.now() < cached.expiresAt) {
      return { token: cached.token, expiresIn: Math.max(0, Math.floor((cached.expiresAt - Date.now()) / 1000)) };
    }
    let res: Response;
    try {
      res = await doFetch(`${baseUrl}/v1/oauth/token`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          resourceOwnerId: apiKey!,
          requestUId: requestId(),
          "accept-language": "EN",
        },
        body: JSON.stringify({ applicationKey: apiKey, applicationSecret: apiSecret }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      fail("scb sandbox token request failed", e);
    }
    if (!res.ok) fail(`scb sandbox token request failed with HTTP ${res.status}`);
    let json: TokenResponse;
    try {
      json = (await res.json()) as TokenResponse;
    } catch (e) {
      fail("scb sandbox token response was not JSON", e);
    }
    const accessToken = asString(json.data?.accessToken);
    if (Number(json.status?.code) !== 1000 || !accessToken) {
      fail("scb sandbox token request was refused");
    }
    const seconds = Number(json.data?.expiresIn);
    const expiresIn = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 1_799;
    const usable = Math.max(30, expiresIn - TOKEN_MARGIN_SECONDS);
    cached = { token: accessToken, expiresAt: Date.now() + usable * 1000 };
    return { token: accessToken, expiresIn };
  }

  return {
    provider: "scb",
    mode: "sandbox",

    async health(): Promise<BankHealth> {
      if (missingCredentials()) {
        return {
          ok: false,
          provider: "scb",
          mode: "sandbox",
          detail: "SCB_API_KEY and SCB_API_SECRET are not set",
        };
      }
      try {
        const { expiresIn } = await token();
        return {
          ok: true,
          provider: "scb",
          mode: "sandbox",
          detail: `oauth token acquired, expires in ${expiresIn}s`,
        };
      } catch (e) {
        return {
          ok: false,
          provider: "scb",
          mode: "sandbox",
          detail: e instanceof ApiException ? e.message : "scb sandbox health check failed",
        };
      }
    },

    async verifySlip(input: SlipVerificationRequest): Promise<SlipVerification> {
      const { token: accessToken } = await token();
      const url = `${baseUrl}/v1/payment/billpayment/transactions/${encodeURIComponent(input.transRef)}?sendingBank=${encodeURIComponent(input.sendingBank)}`;
      let res: Response;
      try {
        res = await doFetch(url, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            resourceOwnerId: apiKey!,
            requestUId: requestId(),
            "accept-language": "EN",
          },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (e) {
        fail("scb sandbox slip verification failed", e);
      }
      if (!res.ok) fail(`scb sandbox slip verification failed with HTTP ${res.status}`);
      let json: SlipResponse;
      try {
        json = (await res.json()) as SlipResponse;
      } catch (e) {
        fail("scb sandbox slip response was not JSON", e);
      }

      const base = {
        provider: "scb" as const,
        mode: "sandbox" as const,
        sendingBank: input.sendingBank,
        transRef: input.transRef,
        sandbox: true as const,
      };
      const data = json.data;
      if (Number(json.status?.code) !== 1000 || !data) {
        return {
          ...base,
          verified: false,
          amountThb: "0.00",
          amountSatang: "0",
          currency: "764",
          message: `slip not verified: ${asString(json.status?.description) ?? "unknown bank response"}`,
        };
      }

      const amountRaw = typeof data.amount === "number" ? String(data.amount) : asString(data.amount);
      const satang = amountRaw ? parseDecimal(amountRaw, 2) : null;
      if (satang === null) fail("scb sandbox slip had no usable amount");
      const amountMatches =
        input.expectedSatang === undefined ? undefined : input.expectedSatang === satang;

      return {
        ...base,
        verified: true,
        sendingBank: asString(data.sendingBank) ?? input.sendingBank,
        transRef: asString(data.transRef) ?? asString(data.transactionId) ?? input.transRef,
        amountThb: formatDecimal(satang, 2),
        amountSatang: satang.toString(),
        currency: asString(data.currencyCode) ?? "764",
        transDate: asString(data.transDate),
        transTime: asString(data.transTime),
        senderName: asString(data.sender?.name) ?? asString(data.sender?.displayName) ?? asString(data.payerName),
        receiverName:
          asString(data.receiver?.name) ?? asString(data.receiver?.displayName) ?? asString(data.payeeName),
        amountMatches,
        message: "SIMULATED: slip verified on the bank sandbox, no money was sent",
      };
    },

    async createPayout(input: PayoutRequest): Promise<PayoutResult> {
      return {
        provider: "scb",
        mode: "sandbox",
        ref: input.demoRef,
        status: "simulated",
        simulated: true,
        message: "SIMULATED: no money was sent",
      };
    },
  };
}
