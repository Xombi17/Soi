import { keccak256, toHex } from "viem";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GET as getBankHealth } from "@/app/api/bank/health/route";
import { POST as postSlipVerify } from "@/app/api/bank/slip/verify/route";
import { GET as getOrderPayout } from "@/app/api/order/[id]/payout/route";
import {
  createBankRail,
  createKBankRail,
  createScbRail,
  createSimulatedBankRail,
  getBankRail,
  SCB_SANDBOX_URL,
} from "@/lib/bank";
import { ApiException } from "@/lib/errors";
import { createMemoryStore } from "@/lib/store/memory";

const globals = globalThis as {
  ethcmBankRail?: unknown;
  ethcmHealth?: unknown;
  ethcmStore?: unknown;
  ethcmMockChain?: unknown;
  ethcmMockSignerKey?: unknown;
};

const ORDER_ID = `0x${"ab".repeat(32)}` as const;
const OTHER_ORDER_ID = `0x${"cd".repeat(32)}` as const;

const kbankSlipReply = {
  rqUID: "test123",
  kbankTxnId: "rrt-6162690955071614990-c-gse1-1769473-70382930-1",
  statusCode: "0000",
  statusMessage: "SUCCESS",
  data: {
    language: "TH",
    transRef: "TESTREF001",
    sendingBank: "014",
    receivingBank: "004",
    transDate: "20200401",
    transTime: "10:15:07",
    sender: { displayName: "นาย ธนาคาร ก", name: "Mr. Thanakarn K" },
    receiver: { displayName: "กสิกร ร", name: "KASIKORN R" },
    amount: 1,
    paidLocalAmount: 1,
    paidLocalCurrency: "764",
  },
};

function post(body: unknown, ip = "203.0.113.7"): Request {
  return new Request("http://test/api/bank/slip/verify", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });
}

const verify = (body: unknown, ip?: string) => postSlipVerify(post(body, ip), undefined);

function kbanksFetch() {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith("/v2/oauth/token")) {
      return Response.json({
        access_token: "tok-123",
        token_type: "Bearer",
        expires_in: "1799",
        status: "approved",
      });
    }
    if (url.endsWith("/v1/verslip/kbank/verify")) return Response.json(kbankSlipReply);
    return new Response("not found", { status: 404 });
  });
  return { fetch, calls };
}

function scbFetch() {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith("/v1/oauth/token")) {
      return Response.json({
        status: { code: 1000, description: "Success" },
        data: { accessToken: "scb-token", tokenType: "Bearer", expiresIn: 1799 },
      });
    }
    if (url.includes("/v1/payment/billpayment/transactions/")) {
      return Response.json({
        status: { code: 1000, description: "Success" },
        data: {
          transactionId: "REF123",
          sendingBank: "014",
          amount: "25.50",
          currencyCode: "764",
          transactionDateandTime: "2026-12-26 10:15:07",
          payerName: "SCB PAYER",
          payeeName: "SCB MERCHANT",
        },
      });
    }
    return new Response("not found", { status: 404 });
  });
  return { fetch, calls };
}

afterEach(() => {
  delete globals.ethcmBankRail;
  delete globals.ethcmHealth;
  delete globals.ethcmStore;
  delete globals.ethcmMockChain;
  delete globals.ethcmMockSignerKey;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("simulated bank rail", () => {
  it("answers health without any network call", async () => {
    const rail = createSimulatedBankRail();
    await expect(rail.health()).resolves.toEqual({
      ok: true,
      provider: "simulated",
      mode: "simulated",
      detail: "local simulator; no bank API is called",
    });
  });

  it("verifies a slip with fixed sandbox data and checks the expected amount", async () => {
    const rail = createSimulatedBankRail();
    const ok = await rail.verifySlip({ transRef: "REF12345", sendingBank: "014", expectedSatang: 100n });
    expect(ok).toMatchObject({
      verified: true,
      provider: "simulated",
      mode: "simulated",
      sendingBank: "014",
      transRef: "REF12345",
      amountThb: "1.00",
      amountSatang: "100",
      currency: "764",
      amountMatches: true,
      sandbox: true,
      message: "SIMULATED: no money was sent",
    });
    const mismatch = await rail.verifySlip({ transRef: "REF12345", sendingBank: "014", expectedSatang: 250n });
    expect(mismatch.amountMatches).toBe(false);
    const unchecked = await rail.verifySlip({ transRef: "REF12345", sendingBank: "014" });
    expect(unchecked.amountMatches).toBeUndefined();
  });

  it("keeps the DEMO- reference and states that no money was sent", async () => {
    const rail = createSimulatedBankRail();
    await expect(rail.createPayout({ orderId: ORDER_ID, demoRef: "DEMO-0001" })).resolves.toEqual({
      provider: "simulated",
      mode: "simulated",
      ref: "DEMO-0001",
      status: "simulated",
      simulated: true,
      message: "SIMULATED: no money was sent",
    });
  });
});

describe("bank rail settings", () => {
  it("defaults to the local simulator", () => {
    expect(createBankRail()).toMatchObject({ provider: "simulated", mode: "simulated" });
  });

  it("ignores BANK_PROVIDER while BANK_MODE is simulated", () => {
    vi.stubEnv("BANK_PROVIDER", "kbank");
    expect(createBankRail()).toMatchObject({ provider: "simulated", mode: "simulated" });
  });

  it.each([
    ["kbank", "kbank"],
    ["scb", "scb"],
    ["simulated", "simulated"],
  ] as const)("BANK_MODE=sandbox with BANK_PROVIDER=%s selects that rail", (provider, expected) => {
    vi.stubEnv("BANK_MODE", "sandbox");
    vi.stubEnv("BANK_PROVIDER", provider);
    const rail = createBankRail();
    expect(rail.provider).toBe(expected);
    expect(rail.mode).toBe("sandbox");
  });

  it("needs KBank env credentials when sandbox is selected (no built-in fallback)", async () => {
    vi.stubEnv("BANK_MODE", "sandbox");
    vi.stubEnv("BANK_PROVIDER", "kbank");
    vi.stubEnv("KBANK_CONSUMER_KEY", "");
    vi.stubEnv("KBANK_CONSUMER_SECRET", "");
    const rail = createBankRail();
    expect(rail).toMatchObject({ provider: "kbank", mode: "sandbox" });
    await expect(rail.health()).resolves.toEqual({
      provider: "kbank",
      mode: "sandbox",
      ok: false,
      detail: "sandbox authorization failed",
    });
  });

  it.each([
    ["BANK_MODE", "live"],
    ["BANK_PROVIDER", "promptpay"],
  ])("rejects an unknown %s", (name, value) => {
    vi.stubEnv("BANK_MODE", name === "BANK_PROVIDER" ? "sandbox" : value);
    vi.stubEnv("BANK_PROVIDER", name === "BANK_PROVIDER" ? value : "simulated");
    expect(() => createBankRail()).toThrow(/must be one of/);
  });

  it("keeps one rail per process", () => {
    expect(getBankRail()).toBe(getBankRail());
  });
});

describe("KBank sandbox rail", () => {
  const config = { baseUrl: "https://openapi-sandbox.kasikornbank.com", consumerKey: "ck", consumerSecret: "cs" };

  it("requests an OAuth token with Basic auth and verifies a slip", async () => {
    const { fetch, calls } = kbanksFetch();
    const rail = createKBankRail({ ...config, fetch });
    const result = await rail.verifySlip({
      transRef: "TESTREF001",
      sendingBank: "014",
      expectedSatang: 100n,
    });

    expect(calls).toHaveLength(2);
    const [tokenCall, verifyCall] = calls;

    expect(tokenCall!.url).toBe("https://openapi-sandbox.kasikornbank.com/v2/oauth/token");
    expect(tokenCall!.init.method).toBe("POST");
    expect(tokenCall!.init.headers).toEqual({
      Authorization: `Basic ${Buffer.from("ck:cs").toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    });
    expect(tokenCall!.init.body).toBe("grant_type=client_credentials");

    expect(verifyCall!.url).toBe("https://openapi-sandbox.kasikornbank.com/v1/verslip/kbank/verify");
    expect(verifyCall!.init.method).toBe("POST");
    expect(verifyCall!.init.headers).toMatchObject({
      Authorization: "Bearer tok-123",
      "Content-Type": "application/json",
    });
    const body = JSON.parse(verifyCall!.init.body as string);
    expect(body.rqUID).toMatch(/^[0-9a-f]{32}$/);
    expect(body.rqDt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+07:00$/);
    expect(body.data).toEqual({ sendingBank: "014", transRef: "TESTREF001" });

    expect(result).toEqual({
      verified: true,
      provider: "kbank",
      mode: "sandbox",
      sendingBank: "014",
      transRef: "TESTREF001",
      amountThb: "1.00",
      amountSatang: "100",
      currency: "764",
      transDate: "20200401",
      transTime: "10:15:07",
      senderName: "Mr. Thanakarn K",
      receiverName: "KASIKORN R",
      amountMatches: true,
      sandbox: true,
      message: "SIMULATED: no money was sent",
    });
  });

  it("refuses a KBank call when consumer credentials are missing", async () => {
    const { fetch, calls } = kbanksFetch();
    const rail = createKBankRail({ baseUrl: config.baseUrl, fetch });
    await expect(rail.verifySlip({ transRef: "TESTREF001", sendingBank: "014" })).rejects.toMatchObject({
      code: "CHAIN_ERROR",
      status: 502,
      message: "KBank sandbox credentials are not configured: set KBANK_CONSUMER_KEY and KBANK_CONSUMER_SECRET",
    });
    expect(calls).toHaveLength(0);
  });

  it("reuses a cached token across calls", async () => {
    const { fetch, calls } = kbanksFetch();
    const rail = createKBankRail({ ...config, fetch });
    await rail.verifySlip({ transRef: "TESTREF001", sendingBank: "014" });
    await rail.verifySlip({ transRef: "TESTREF001", sendingBank: "014" });
    expect(calls.filter((c) => c.url.endsWith("/v2/oauth/token"))).toHaveLength(1);
    expect(calls.filter((c) => c.url.endsWith("/v1/verslip/kbank/verify"))).toHaveLength(2);
  });

  it("reports a refused slip as unverified", async () => {
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/v2/oauth/token")) {
        return Response.json({ access_token: "tok", expires_in: "1799" });
      }
      return Response.json({ statusCode: "1004", statusMessage: "SLIP NOT FOUND", data: null });
    });
    const rail = createKBankRail({ ...config, fetch });
    await expect(rail.verifySlip({ transRef: "NOPE1234", sendingBank: "014" })).resolves.toMatchObject({
      verified: false,
      amountSatang: "0",
      message: "SIMULATED: no money was sent. Slip not verified.",
    });
  });

  it("reports health ok after obtaining a token, and 503-style detail when it fails", async () => {
    const { fetch } = kbanksFetch();
    await expect(createKBankRail({ ...config, fetch }).health()).resolves.toEqual({
      ok: true,
      provider: "kbank",
      mode: "sandbox",
      detail: "oauth token acquired, expires in 1799s",
    });

    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const health = await createKBankRail({ ...config, fetch: down }).health();
    expect(health).toMatchObject({ ok: false, provider: "kbank", mode: "sandbox" });
  });

  it("fails with CHAIN_ERROR and never leaks the credentials or token", async () => {
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/v2/oauth/token")) {
        return Response.json({ access_token: "secret-token", expires_in: "1799" });
      }
      return new Response("denied", { status: 401 });
    });
    const rail = createKBankRail({ ...config, fetch });
    const err = await rail
      .verifySlip({ transRef: "TESTREF001", sendingBank: "014" })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiException);
    expect(err).toMatchObject({
      code: "CHAIN_ERROR",
      status: 502,
      message: "kbank sandbox slip verification failed with HTTP 401",
    });
    expect(JSON.stringify(err)).not.toContain("secret-token");
    expect(JSON.stringify(err)).not.toContain(Buffer.from("ck:cs").toString("base64"));
  });

  it("keeps the payout simulated", async () => {
    const { fetch } = kbanksFetch();
    await expect(
      createKBankRail({ ...config, fetch }).createPayout({ orderId: ORDER_ID, demoRef: "DEMO-0009" }),
    ).resolves.toMatchObject({
      provider: "kbank",
      mode: "sandbox",
      ref: "DEMO-0009",
      simulated: true,
      message: "SIMULATED: no money was sent",
    });
  });
});

describe("SCB sandbox rail", () => {
  const config = { baseUrl: SCB_SANDBOX_URL, apiKey: "scb-key", apiSecret: "scb-secret" };

  it("requires SCB_API_KEY and SCB_API_SECRET", async () => {
    const rail = createScbRail({ baseUrl: SCB_SANDBOX_URL });
    await expect(rail.health()).resolves.toEqual({
      ok: false,
      provider: "scb",
      mode: "sandbox",
      detail: "sandbox authorization failed",
    });
    await expect(rail.verifySlip({ transRef: "REF123", sendingBank: "014" })).rejects.toMatchObject({
      code: "CHAIN_ERROR",
      message: "SCB sandbox credentials are not configured: set SCB_API_KEY and SCB_API_SECRET",
    });
  });

  it("requests a token and verifies a slip through the bill payment transactions API", async () => {
    const { fetch, calls } = scbFetch();
    const rail = createScbRail({ ...config, fetch });
    const result = await rail.verifySlip({
      transRef: "REF123",
      sendingBank: "014",
      expectedSatang: 2550n,
    });

    expect(calls).toHaveLength(2);
    const [tokenCall, verifyCall] = calls;

    expect(tokenCall!.url).toBe(`${SCB_SANDBOX_URL}/v1/oauth/token`);
    expect(tokenCall!.init.method).toBe("POST");
    const tokenHeaders = tokenCall!.init.headers as Record<string, string>;
    expect(tokenHeaders["resourceOwnerId"]).toBe("scb-key");
    expect(tokenHeaders["requestUId"]).toMatch(/^[0-9a-f]{32}$/);
    expect(tokenHeaders["accept-language"]).toBe("EN");
    expect(JSON.parse(tokenCall!.init.body as string)).toEqual({
      applicationKey: "scb-key",
      applicationSecret: "scb-secret",
    });

    expect(verifyCall!.url).toBe(
      `${SCB_SANDBOX_URL}/v1/payment/billpayment/transactions/REF123?sendingBank=014`,
    );
    expect(verifyCall!.init.method).toBe("GET");
    const verifyHeaders = verifyCall!.init.headers as Record<string, string>;
    expect(verifyHeaders.Authorization).toBe("Bearer scb-token");
    expect(verifyHeaders.resourceOwnerId).toBe("scb-key");
    expect(verifyHeaders.requestUId).toMatch(/^[0-9a-f]{32}$/);

    expect(result).toMatchObject({
      verified: true,
      provider: "scb",
      mode: "sandbox",
      sendingBank: "014",
      transRef: "REF123",
      amountThb: "25.50",
      amountSatang: "2550",
      currency: "764",
      senderName: "SCB PAYER",
      receiverName: "SCB MERCHANT",
      amountMatches: true,
      sandbox: true,
    });
  });

  it("reports a refused slip as unverified", async () => {
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/v1/oauth/token")) {
        return Response.json({
          status: { code: 1000 },
          data: { accessToken: "tok", expiresIn: 1799 },
        });
      }
      return Response.json({
        status: { code: 1200, description: "Transaction not found" },
        data: null,
      });
    });
    const rail = createScbRail({ ...config, fetch });
    await expect(rail.verifySlip({ transRef: "NOPE1234", sendingBank: "014" })).resolves.toMatchObject({
      verified: false,
      message: "SIMULATED: no money was sent. Slip not verified.",
    });
  });

  it("reports health ok once a token is issued", async () => {
    const { fetch } = scbFetch();
    await expect(createScbRail({ ...config, fetch }).health()).resolves.toEqual({
      ok: true,
      provider: "scb",
      mode: "sandbox",
      detail: "oauth token acquired, expires in 1799s",
    });
  });
});

describe("bank routes", () => {
  it("GET /api/bank/health reports the simulator", async () => {
    const res = await getBankHealth();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      provider: "simulated",
      mode: "simulated",
      detail: "local simulator; no bank API is called",
    });
  });

  it("GET /api/bank/health checks the KBank sandbox token in sandbox mode", async () => {
    vi.stubEnv("BANK_MODE", "sandbox");
    vi.stubEnv("BANK_PROVIDER", "kbank");
    vi.stubEnv("KBANK_BASE_URL", "https://openapi-sandbox.kasikornbank.com");
    vi.stubEnv("KBANK_CONSUMER_KEY", "test-consumer-key");
    vi.stubEnv("KBANK_CONSUMER_SECRET", "test-consumer-secret");
    const { fetch } = kbanksFetch();
    vi.stubGlobal("fetch", fetch);
    const res = await getBankHealth();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      provider: "kbank",
      mode: "sandbox",
      detail: "oauth token acquired, expires in 1799s",
    });
  });

  it("GET /api/bank/health asks the bank once for 50 callers, and again 10 s later", async () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });
    vi.stubEnv("BANK_MODE", "sandbox");
    vi.stubEnv("BANK_PROVIDER", "kbank");
    vi.stubEnv("KBANK_BASE_URL", "https://openapi-sandbox.kasikornbank.com");
    vi.stubEnv("KBANK_CONSUMER_KEY", "test-consumer-key");
    vi.stubEnv("KBANK_CONSUMER_SECRET", "test-consumer-secret");
    // A failed token is not cached by the rail, so each check is one request.
    const fetch = vi.fn(async () => new Response("no", { status: 500 }));
    vi.stubGlobal("fetch", fetch);
    const callers = await Promise.all(Array.from({ length: 50 }, () => getBankHealth()));
    expect(callers.map((res) => res.status)).toEqual(Array(50).fill(503));
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.setSystemTime(1_010_000);
    expect((await getBankHealth()).status).toBe(503);
    expect(fetch).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("GET /api/bank/health answers 503 when SCB credentials are missing", async () => {
    vi.stubEnv("BANK_MODE", "sandbox");
    vi.stubEnv("BANK_PROVIDER", "scb");
    vi.stubEnv("SCB_API_KEY", undefined);
    vi.stubEnv("SCB_API_SECRET", undefined);
    const res = await getBankHealth();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      ok: false,
      provider: "scb",
      mode: "sandbox",
      detail: "sandbox authorization failed",
    });
  });

  it("POST /api/bank/slip/verify checks the expected amount on the simulator", async () => {
    const res = await verify({ transRef: "REF12345", sendingBank: "014", expectedThb: "1.00" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      verified: true,
      provider: "simulated",
      amountThb: "1.00",
      amountMatches: true,
      sandbox: true,
    });

    const wrong = await verify(
      { transRef: "REF12345", sendingBank: "014", expectedThb: "2.00" },
      "203.0.113.8",
    );
    expect(await wrong.json()).toMatchObject({ amountMatches: false });
  });

  it("POST /api/bank/slip/verify validates its body", async () => {
    const res = await verify({ transRef: "short", sendingBank: "014" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: { code: "NOT_ALLOWED", message: "invalid field: transRef" },
    });

    const badAmount = await verify(
      { transRef: "REF12345", sendingBank: "014", expectedThb: "1.234" },
      "203.0.113.9",
    );
    expect(badAmount.status).toBe(400);
  });

  it("POST /api/bank/slip/verify calls the KBank sandbox in sandbox mode", async () => {
    vi.stubEnv("BANK_MODE", "sandbox");
    vi.stubEnv("BANK_PROVIDER", "kbank");
    vi.stubEnv("KBANK_BASE_URL", "https://openapi-sandbox.kasikornbank.com");
    vi.stubEnv("KBANK_CONSUMER_KEY", "test-consumer-key");
    vi.stubEnv("KBANK_CONSUMER_SECRET", "test-consumer-secret");
    const { fetch, calls } = kbanksFetch();
    vi.stubGlobal("fetch", fetch);
    const res = await verify({ transRef: "TESTREF001", sendingBank: "014", expectedThb: "1.00" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      verified: true,
      provider: "kbank",
      transRef: "TESTREF001",
      amountThb: "1.00",
      amountMatches: true,
    });
    expect(calls).toHaveLength(2);
  });

  it("POST /api/bank/slip/verify answers BUSY after the bank bucket is full", async () => {
    vi.stubEnv("BANK_MODE", "simulated");
    delete globals.ethcmBankRail;
    for (let i = 0; i < 20; i++) {
      const ok = await verify({ transRef: "REF12345", sendingBank: "014" }, "198.51.100.1");
      expect(ok.status).toBe(200);
    }
    const busy = await verify({ transRef: "REF12345", sendingBank: "014" }, "198.51.100.1");
    expect(busy.status).toBe(429);
    expect(await busy.json()).toMatchObject({ error: { code: "BUSY" } });
  });

  it("GET /api/order/:id/payout shows the simulated payout rail", async () => {
    const store = createMemoryStore();
    globals.ethcmStore = store;
    await store.set(`order:${ORDER_ID}:settlementTx`, OTHER_ORDER_ID);
    await store.set(`payout:${ORDER_ID}`, {
      ref: "DEMO-0001",
      transRefHash: keccak256(toHex("DEMO-0001")),
    });
    const res = await getOrderPayout(new Request("http://test/api/order/x/payout"), {
      params: Promise.resolve({ id: ORDER_ID }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      orderId: ORDER_ID,
      settlementTx: OTHER_ORDER_ID,
      transRefHash: keccak256(toHex("DEMO-0001")),
      ref: "DEMO-0001",
      provider: "simulated",
      mode: "simulated",
      status: "simulated",
      simulated: true,
      message: "SIMULATED: no money was sent",
    });
  });

  it("GET /api/order/:id/payout answers 404 without a payout record", async () => {
    globals.ethcmStore = createMemoryStore();
    const res = await getOrderPayout(new Request("http://test/api/order/x/payout"), {
      params: Promise.resolve({ id: OTHER_ORDER_ID }),
    });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: { code: "TX_NOT_FOUND", message: "no payout for this order" },
    });
  });
});

describe("sandbox safeguards", () => {
  it("refreshes SCB tokens one minute before expiry", async () => {
    vi.useFakeTimers();
    try {
      const { fetch, calls } = scbFetch();
      const rail = createScbRail({ baseUrl: SCB_SANDBOX_URL, apiKey: "key", apiSecret: "secret", fetch });
      await rail.health();
      vi.advanceTimersByTime(1738999);
      await rail.health();
      expect(calls).toHaveLength(1);
      vi.advanceTimersByTime(1);
      await rail.health();
      expect(calls).toHaveLength(2);
      expect(calls[0]?.init.redirect).toBe("error");
    } finally {
      vi.useRealTimers();
    }
  });

  it("never forwards credentials to a different host", async () => {
    const fetch = vi.fn();
    const rail = createScbRail({ baseUrl: "https://other.invalid", apiKey: "key", apiSecret: "secret", fetch });
    expect((await rail.health()).ok).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("discards transport errors before the route logger sees them", async () => {
    const fetch = vi.fn().mockRejectedValue(new Error("sensitive-header"));
    const rail = createScbRail({ baseUrl: SCB_SANDBOX_URL, apiKey: "key", apiSecret: "secret", fetch });
    await expect(rail.verifySlip({ transRef: "REF123", sendingBank: "014" })).rejects.toMatchObject({
      code: "CHAIN_ERROR", status: 502, message: "scb sandbox token request failed",
    });
    expect(JSON.stringify(await rail.health())).not.toContain("sensitive-header");
  });
});
