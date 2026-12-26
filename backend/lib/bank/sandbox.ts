import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiException } from "@/lib/errors";
import { formatDecimal, parseDecimal } from "@/lib/money";
import { simulatedPayout } from "./simulated";
import type { BankRail } from "./types";

export const KBANK_SANDBOX_URL = "https://openapi-sandbox.kasikornbank.com";
export const SCB_SANDBOX_URL = "https://api-sandbox.partners.scb/partners/sandbox";

type Config = { baseUrl: string; fetch?: typeof fetch };
type KBank = Config & { provider: "kbank"; consumerKey?: string; consumerSecret?: string };
type Scb = Config & { provider: "scb"; apiKey?: string; apiSecret?: string };

export const createKBankRail = (config: Omit<KBank, "provider">) =>
  sandbox({ ...config, provider: "kbank" });
export const createScbRail = (config: Omit<Scb, "provider">) =>
  sandbox({ ...config, provider: "scb" });

const requestId = () => randomUUID().replaceAll("-", "");
const text = z.string().nullish();
const party = z.object({ name: text, displayName: text }).nullish();
const slip = z.object({
  amount: z.union([z.string(), z.number()]),
  paidLocalCurrency: text, currencyCode: text, transDate: text, transTime: text,
  transactionDateandTime: text, transRef: text, transactionId: text, sendingBank: text,
  sender: party, receiver: party, payerName: text, payeeName: text,
});
const scbStatus = z.object({ code: z.union([z.number(), z.string()]) });
const lifetime = z.union([z.number(), z.string()]).transform(Number).pipe(z.number().positive());
const bearer = z.string().regex(/^[A-Za-z0-9._~+/-]+=*$/);
const kToken = z.object({
  access_token: bearer, expires_in: lifetime, status: z.literal("approved").optional(),
});
const scbToken = z.object({
  status: scbStatus, data: z.object({ accessToken: bearer, expiresIn: lifetime }),
});

function fail(message: string): never {
  throw new ApiException("CHAIN_ERROR", message, 502);
}

function sandbox(config: KBank | Scb): BankRail {
  const { provider } = config;
  const meta = { provider, mode: "sandbox" } as const;
  const base = provider === "kbank" ? KBANK_SANDBOX_URL : SCB_SANDBOX_URL;
  const scbHeaders = () => ({
    resourceOwnerId: config.provider === "scb" ? config.apiKey ?? "" : "",
    requestUId: requestId(), "accept-language": "EN",
  });
  let cached: { token: string; expiresAt: number } | undefined;

  async function request(path: string, operation: string, init: RequestInit): Promise<unknown> {
    if (config.baseUrl.replace(/\/+$/, "") !== base) fail("invalid sandbox URL");
    const message = `${provider} sandbox ${operation} failed`;
    let response;
    try {
      response = await (config.fetch ?? fetch)(base + path, {
        ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
      });
    } catch {
      // The API logger prints causes, which can contain headers or response fragments.
      fail(message);
    }
    if (!response.ok) {
      if (response.status === 401) cached = undefined;
      fail(`${message} with HTTP ${response.status}`);
    }
    return response.json().catch(() => fail(message));
  }

  async function token() {
    if (cached && Date.now() < cached.expiresAt - 60_000) return cached;
    const start = Date.now();
    let value, seconds;
    if (config.provider === "kbank") {
      const consumerKey = config.consumerKey?.trim();
      const consumerSecret = config.consumerSecret?.trim();
      if (!consumerKey || !consumerSecret) {
        fail("KBank sandbox credentials are not configured: set KBANK_CONSUMER_KEY and KBANK_CONSUMER_SECRET");
      }
      const basic = Buffer.from(`${consumerKey}:${consumerSecret}`).toString("base64");
      const result = kToken.safeParse(await request("/v2/oauth/token", "token request", {
        method: "POST",
        headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: "grant_type=client_credentials",
      }));
      if (!result.success) fail("kbank sandbox token request was refused");
      value = result.data.access_token;
      seconds = result.data.expires_in;
    } else {
      if (!config.apiKey?.trim() || !config.apiSecret?.trim()) {
        fail("SCB sandbox credentials are not configured: set SCB_API_KEY and SCB_API_SECRET");
      }
      const result = scbToken.safeParse(await request("/v1/oauth/token", "token request", {
        method: "POST", headers: { ...scbHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ applicationKey: config.apiKey, applicationSecret: config.apiSecret }),
      }));
      if (!result.success || Number(result.data.status.code) !== 1000) fail("scb sandbox token request was refused");
      value = result.data.data.accessToken;
      seconds = result.data.data.expiresIn;
    }
    cached = { token: value, expiresAt: start + seconds * 1000 };
    return cached;
  }

  return {
    ...meta,
    createPayout: simulatedPayout,
    async health() {
      try {
        const { expiresAt } = await token();
        const seconds = Math.ceil((expiresAt - Date.now()) / 1000);
        return { ...meta, ok: true, detail: `oauth token acquired, expires in ${seconds}s` };
      } catch {
        return { ...meta, ok: false, detail: "sandbox authorization failed" };
      }
    },
    async verifySlip({ sendingBank, transRef, expectedSatang }) {
      const Authorization = `Bearer ${(await token()).token}`;
      const operation = "slip verification";
      let data;
      if (provider === "kbank") {
        const rqDt = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 19) + "+07:00";
        const reply = await request("/v1/verslip/kbank/verify", operation, {
          method: "POST", headers: { Authorization, "Content-Type": "application/json" },
          body: JSON.stringify({ rqUID: requestId(), rqDt, data: { sendingBank, transRef } }),
        });
        const result = z.object({ statusCode: z.string(), data: z.unknown() }).safeParse(reply);
        if (!result.success) fail("invalid sandbox reply");
        if (result.data.statusCode === "0000") data = result.data.data ?? null;
      } else {
        const path = `/v1/payment/billpayment/transactions/${encodeURIComponent(transRef)}?sendingBank=${encodeURIComponent(sendingBank)}`;
        const reply = await request(path, operation, { method: "GET", headers: { ...scbHeaders(), Authorization } });
        const result = z.object({ status: scbStatus, data: z.unknown() }).safeParse(reply);
        if (!result.success) fail("invalid sandbox reply");
        if (Number(result.data.status.code) === 1000) data = result.data.data ?? null;
      }
      const common = { ...meta, sandbox: true, sendingBank, transRef, currency: "764" } as const;
      if (data === undefined) {
        return { ...common, verified: false, amountThb: "0.00", amountSatang: "0",
          message: "SIMULATED: no money was sent. Slip not verified." };
      }
      const parsed = slip.safeParse(data);
      if (!parsed.success) fail("invalid sandbox slip");
      const d = parsed.data;
      const satang = parseDecimal(String(d.amount), 2);
      if (satang === null || !["764", "THB"].includes(d.paidLocalCurrency ?? d.currencyCode ?? "764")) {
        fail("invalid sandbox THB amount");
      }
      const [date, time] = d.transactionDateandTime?.split(/[ T]/) ?? [];
      return {
        ...common, verified: true, sendingBank: d.sendingBank ?? sendingBank,
        transRef: d.transRef ?? d.transactionId ?? transRef,
        amountThb: formatDecimal(satang, 2), amountSatang: satang.toString(),
        amountMatches: expectedSatang === undefined ? undefined : expectedSatang === satang,
        transDate: d.transDate ?? date, transTime: d.transTime ?? time,
        senderName: d.sender?.name ?? d.sender?.displayName ?? d.payerName ?? undefined,
        receiverName: d.receiver?.name ?? d.receiver?.displayName ?? d.payeeName ?? undefined,
        message: "SIMULATED: no money was sent",
      };
    },
  };
}
