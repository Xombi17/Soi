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
// Refresh this long before the bank says the token expires.
const TOKEN_MARGIN_SECONDS = 60;

export type KBankConfig = {
  baseUrl: string;
  consumerKey: string;
  consumerSecret: string;
  fetch?: typeof fetch;
};

type TokenResponse = {
  access_token?: unknown;
  token_type?: unknown;
  expires_in?: unknown;
  status?: unknown;
};

type VerifyResponse = {
  statusCode?: unknown;
  statusMessage?: unknown;
  data?: {
    transRef?: unknown;
    sendingBank?: unknown;
    transDate?: unknown;
    transTime?: unknown;
    amount?: unknown;
    paidLocalCurrency?: unknown;
    currencyCode?: unknown;
    sender?: { name?: unknown };
    receiver?: { name?: unknown };
  } | null;
};

const asString = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

function bangkokIso(now: Date): string {
  // KBank expects the request time with a +07:00 offset.
  const shifted = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return `${shifted.toISOString().slice(0, 19)}+07:00`;
}

function fail(message: string, cause?: unknown): never {
  throw new ApiException("CHAIN_ERROR", message, 502, cause === undefined ? undefined : { cause });
}

export function createKBankRail(config: KBankConfig): BankRail {
  const baseUrl = config.baseUrl.replace(/\/+$/, "");
  const doFetch = config.fetch ?? fetch;
  let cached: { token: string; expiresAt: number } | null = null;

  async function token(): Promise<{ token: string; expiresIn: number }> {
    if (cached && Date.now() < cached.expiresAt) {
      return { token: cached.token, expiresIn: Math.max(0, Math.floor((cached.expiresAt - Date.now()) / 1000)) };
    }
    const basic = Buffer.from(`${config.consumerKey}:${config.consumerSecret}`).toString("base64");
    let res: Response;
    try {
      res = await doFetch(`${baseUrl}/v2/oauth/token`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${basic}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: "grant_type=client_credentials",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      fail("kbank sandbox token request failed", e);
    }
    if (!res.ok) fail(`kbank sandbox token request failed with HTTP ${res.status}`);
    let json: TokenResponse;
    try {
      json = (await res.json()) as TokenResponse;
    } catch (e) {
      fail("kbank sandbox token response was not JSON", e);
    }
    const accessToken = asString(json.access_token);
    if (!accessToken) fail("kbank sandbox token response had no access_token");
    const seconds = Number(json.expires_in);
    const expiresIn = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 1_799;
    const usable = Math.max(30, expiresIn - TOKEN_MARGIN_SECONDS);
    cached = { token: accessToken, expiresAt: Date.now() + usable * 1000 };
    return { token: accessToken, expiresIn };
  }

  async function authorizedJson(path: string, init: RequestInit): Promise<Response> {
    const { token: accessToken } = await token();
    try {
      return await doFetch(`${baseUrl}${path}`, {
        ...init,
        headers: {
          ...(init.headers ?? {}),
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      fail("kbank sandbox request failed", e);
    }
  }

  return {
    provider: "kbank",
    mode: "sandbox",

    async health(): Promise<BankHealth> {
      try {
        const { expiresIn } = await token();
        return {
          ok: true,
          provider: "kbank",
          mode: "sandbox",
          detail: `oauth token acquired, expires in ${expiresIn}s`,
        };
      } catch (e) {
        return {
          ok: false,
          provider: "kbank",
          mode: "sandbox",
          detail: e instanceof ApiException ? e.message : "kbank sandbox health check failed",
        };
      }
    },

    async verifySlip(input: SlipVerificationRequest): Promise<SlipVerification> {
      const res = await authorizedJson("/v1/verslip/kbank/verify", {
        method: "POST",
        body: JSON.stringify({
          rqUID: randomUUID().replace(/-/g, ""),
          rqDt: bangkokIso(new Date()),
          data: { sendingBank: input.sendingBank, transRef: input.transRef },
        }),
      });
      if (!res.ok) fail(`kbank sandbox slip verification failed with HTTP ${res.status}`);
      let json: VerifyResponse;
      try {
        json = (await res.json()) as VerifyResponse;
      } catch (e) {
        fail("kbank sandbox slip response was not JSON", e);
      }

      const base = {
        provider: "kbank" as const,
        mode: "sandbox" as const,
        sendingBank: input.sendingBank,
        transRef: input.transRef,
        sandbox: true as const,
      };
      if (asString(json.statusCode) !== "0000" || !json.data) {
        return {
          ...base,
          verified: false,
          amountThb: "0.00",
          amountSatang: "0",
          currency: "764",
          message: `slip not verified: ${asString(json.statusMessage) ?? "unknown bank response"}`,
        };
      }

      const data = json.data;
      const amountRaw = typeof data.amount === "number" ? String(data.amount) : asString(data.amount);
      const satang = amountRaw ? parseDecimal(amountRaw, 2) : null;
      if (satang === null) fail("kbank sandbox slip had no usable amount");
      const amountMatches =
        input.expectedSatang === undefined ? undefined : input.expectedSatang === satang;

      return {
        ...base,
        verified: true,
        sendingBank: asString(data.sendingBank) ?? input.sendingBank,
        transRef: asString(data.transRef) ?? input.transRef,
        amountThb: formatDecimal(satang, 2),
        amountSatang: satang.toString(),
        currency: asString(data.paidLocalCurrency) ?? asString(data.currencyCode) ?? "764",
        transDate: asString(data.transDate),
        transTime: asString(data.transTime),
        senderName: asString(data.sender?.name),
        receiverName: asString(data.receiver?.name),
        amountMatches,
        message: "SIMULATED: slip verified on the bank sandbox, no money was sent",
      };
    },

    async createPayout(input: PayoutRequest): Promise<PayoutResult> {
      // A merchant transfer needs a Corporate Fund Transfer product; sandbox has no such
      // credential here, so the ledger keeps the DEMO- reference and no money moves.
      return {
        provider: "kbank",
        mode: "sandbox",
        ref: input.demoRef,
        status: "simulated",
        simulated: true,
        message: "SIMULATED: no money was sent",
      };
    },
  };
}
