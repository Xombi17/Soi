import type { Hex, QuoteRequest, QuoteResponse } from "@ethcm/api";
import { quoteTypedData } from "@ethcm/contracts";
import { concat, keccak256, recoverTypedDataAddress, stringToBytes, toHex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as postPreview } from "@/app/api/quote/preview/route";
import { POST } from "@/app/api/quote/route";
import { readAuditEvents } from "@/lib/audit";
import { createMockChain } from "@/lib/chain/mock";
import { createQuote, type QuoteDeps, type StoredOrder } from "@/lib/quote";
import type { Rate } from "@/lib/rate";
import { getStore } from "@/lib/store";
import { createMemoryStore } from "@/lib/store/memory";

import { DEMO_PROXY, qrPayload } from "./qr-payload";

const PAYER = "0x000000000000000000000000000000000000dEaD";
const KEY = generatePrivateKey();
const NOW = 1_800_000_000;

function setup(thbPerUsdc = "33.80") {
  const rate: Rate = { thbPerUsdc, source: "coinbase", spreadBps: 40 };
  const deps: QuoteDeps = {
    chain: createMockChain(),
    store: createMemoryStore({ now: () => NOW }),
    rate: async () => rate,
    now: () => NOW,
  };
  const quote = (request: Partial<QuoteRequest> = {}) =>
    createQuote(deps, { qrPayload: qrPayload(), thbAmount: "100", payer: PAYER, ...request });
  return { deps, rate, quote };
}

function signerOf({ quote, signature }: QuoteResponse): Promise<Hex> {
  const data = quoteTypedData(10, "0x1111111111111111111111111111111111111111", {
    orderId: quote.orderId,
    payer: quote.payer,
    qrCommitment: quote.qrCommitment,
    thbSatang: BigInt(quote.thbSatang),
    tokenAmount: BigInt(quote.tokenAmount),
    expiry: BigInt(quote.expiry),
  });
  return recoverTypedDataAddress({ ...data, signature });
}

beforeEach(() => {
  vi.stubEnv("ALLOWED_QR_OR_WALLETS", DEMO_PROXY);
  vi.stubEnv("QUOTE_SIGNER_KEY", KEY);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("createQuote", () => {
  it("signs a quote for an allowlisted QR", async () => {
    const { quote, rate } = setup();
    const res = await quote();

    expect(res).toEqual({
      quote: {
        orderId: expect.stringMatching(/^0x[0-9a-f]{64}$/),
        payer: PAYER,
        qrCommitment: expect.stringMatching(/^0x[0-9a-f]{64}$/),
        thbSatang: "10000",
        tokenAmount: "2970415",
        expiry: String(NOW + 120),
      },
      merchant: { maskedId: "****0000" },
      rate,
      signature: expect.stringMatching(/^0x[0-9a-f]{130}$/),
    });
    expect(await signerOf(res)).toBe(privateKeyToAccount(KEY).address);
  });

  it.each([
    ["orderId", `0x${"01".repeat(32)}`],
    ["payer", "0x000000000000000000000000000000000000bEEF"],
    ["qrCommitment", `0x${"02".repeat(32)}`],
    ["thbSatang", "10001"],
    ["tokenAmount", "2970416"],
    ["expiry", String(NOW + 121)],
  ])("covers %s with the signature", async (field, other) => {
    const res = await setup().quote();
    const changed = { ...res, quote: { ...res.quote, [field]: other } };
    expect(await signerOf(changed)).not.toBe(privateKeyToAccount(KEY).address);
  });

  it("commits to the salted QR and keeps neither the payload nor the proxy id", async () => {
    const { quote, deps, rate } = setup();
    const res = await quote();
    const stored = await deps.store.get<StoredOrder>(`order:${res.quote.orderId}`);

    expect(stored).toEqual({ quote: res.quote, salt: stored!.salt, rate, maskedId: "****0000" });
    expect(res.quote.qrCommitment).toBe(
      keccak256(concat([stored!.salt, toHex(stringToBytes(qrPayload()))])),
    );
    expect(JSON.stringify(stored)).not.toContain(DEMO_PROXY);
    expect(JSON.stringify(stored)).not.toContain(qrPayload());
  });

  it("commits to the same trimmed string it parsed", async () => {
    const { quote, deps } = setup();
    const res = await quote({ qrPayload: ` \n${qrPayload()}\r\n ` });
    const stored = await deps.store.get<StoredOrder>(`order:${res.quote.orderId}`);

    expect(res.quote.qrCommitment).toBe(
      keccak256(concat([stored!.salt, toHex(stringToBytes(qrPayload()))])),
    );
  });

  it("gives every quote a new order id and commitment", async () => {
    const { quote } = setup();
    const [a, b] = [await quote(), await quote()];
    expect(a.quote.orderId).not.toBe(b.quote.orderId);
    expect(a.quote.qrCommitment).not.toBe(b.quote.qrCommitment);
  });

  it("takes the amount from a QR that has one", async () => {
    const { quote } = setup();
    const payload = qrPayload({ amount: "100.00" });
    for (const thbAmount of [undefined, "100", "100.00"]) {
      const res = await quote({ qrPayload: payload, thbAmount });
      expect(res.quote.thbSatang).toBe("10000");
    }
  });

  it.each<[string, Partial<QuoteRequest>]>([
    ["a broken QR", { qrPayload: "hello" }],
    ["no amount anywhere", { thbAmount: undefined }],
    ["a zero amount", { thbAmount: "0.00" }],
    ["a zero amount in the QR", { qrPayload: qrPayload({ amount: "0" }), thbAmount: undefined }],
    ["more than 2 decimals", { thbAmount: "1.234" }],
    ["two different amounts", { qrPayload: qrPayload({ amount: "99" }) }],
  ])("answers BAD_QR for %s", async (_, request) => {
    await expect(setup().quote(request)).rejects.toMatchObject({ code: "BAD_QR" });
  });

  it("answers NOT_ALLOWED for a QR that is not on the list, before looking at the amount", async () => {
    const other = qrPayload({ proxy: "0066811111111" });
    await expect(setup().quote({ qrPayload: other })).rejects.toMatchObject({
      code: "NOT_ALLOWED",
    });
    await expect(
      setup().quote({ qrPayload: other, thbAmount: undefined }),
    ).rejects.toMatchObject({ code: "NOT_ALLOWED" });
  });

  it("allows nothing when the list is empty", async () => {
    vi.stubEnv("ALLOWED_QR_OR_WALLETS", "");
    await expect(setup().quote()).rejects.toMatchObject({ code: "NOT_ALLOWED" });
  });

  it("allows exactly 5 USDC", async () => {
    const res = await setup("33.7344").quote({ thbAmount: "168" });
    expect(res.quote.tokenAmount).toBe("5000000");
  });

  it.each([
    ["one unit more", "33.73439999", "168"],
    ["a large amount", "33.80", "5000"],
    ["an absurd amount", "33.80", "9".repeat(38)],
  ])("answers OVER_CAP for %s", async (_, thbPerUsdc, thbAmount) => {
    await expect(setup(thbPerUsdc).quote({ thbAmount })).rejects.toMatchObject({
      code: "OVER_CAP",
    });
  });

  it("uses one random key per process when none is set in mock", async () => {
    vi.stubEnv("QUOTE_SIGNER_KEY", "");
    const { quote } = setup();
    const signers = [await signerOf(await quote()), await signerOf(await quote())];
    expect(signers[0]).toBe(signers[1]);
    expect(signers[0]).not.toBe(privateKeyToAccount(KEY).address);
  });

  it("needs a key in live mode", async () => {
    vi.stubEnv("QUOTE_SIGNER_KEY", "");
    const { deps } = setup();
    const live = { ...deps, chain: { ...deps.chain, mode: "live" as const } };
    await expect(
      createQuote(live, { qrPayload: qrPayload(), thbAmount: "100", payer: PAYER }),
    ).rejects.toThrow("QUOTE_SIGNER_KEY is required");
  });

  it("does not repeat a bad key in the error", async () => {
    vi.stubEnv("QUOTE_SIGNER_KEY", "0xsecret");
    const error = await setup()
      .quote()
      .catch((e: Error) => e);
    expect((error as Error).message).toBe("QUOTE_SIGNER_KEY is not a valid private key");
  });
});

describe("POST /api/quote/preview", () => {
  const post = (qr: string, thbAmount?: string) =>
    postPreview(new Request("http://test/api/quote/preview", {
      method: "POST",
      body: JSON.stringify({ qrPayload: qr, thbAmount }),
    }), undefined);

  beforeEach(() => {
    vi.stubGlobal("fetch", async () => Response.json({ data: { amount: "33.80" } }));
    vi.stubEnv("QUOTE_SIGNER_KEY", "invalid");
  });

  it("prices external recipients without a payer, signature, order or recipient details", async () => {
    const other = qrPayload({ proxy: "0066811111111" });
    const res = await post(other, "100");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      thbSatang: "10000",
      tokenAmount: "2970415",
      feeMicro: "11835",
      rate: { thbPerUsdc: "33.80", source: "coinbase", spreadBps: 40 },
      eligible: false,
    });
    await expect(setup().quote({ qrPayload: other })).rejects.toMatchObject({ code: "NOT_ALLOWED" });
  });

  it("checks the payment cap separately from previewing a preset amount", async () => {
    expect(await (await post(qrPayload({ amount: "100" }))).json()).toMatchObject({
      thbSatang: "10000", eligible: true,
    });
    expect(await (await post(qrPayload({ amount: "500" }))).json()).toMatchObject({
      thbSatang: "50000", eligible: false,
    });
  });

  it("still checks the CRC and rejects conflicting amounts", async () => {
    const fixed = qrPayload({ amount: "20" });
    const damaged = fixed.replace("540220", "540221");
    for (const res of [await post(damaged), await post(fixed, "21")]) {
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: { code: "BAD_QR" } });
    }
  });
});

describe("POST /api/quote", () => {
  const post = (body: unknown) =>
    POST(
      new Request("http://test/api/quote", {
        method: "POST",
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
      undefined,
    );

  const body = { qrPayload: qrPayload(), thbAmount: "100", payer: PAYER.toLowerCase() };

  beforeEach(() => {
    vi.stubGlobal("fetch", async () => Response.json({ data: { amount: "33.80" } }));
  });

  it("answers with a quote and a checksummed payer", async () => {
    const res = await post(body);
    expect(res.status).toBe(200);
    const json = (await res.json()) as QuoteResponse;
    expect(json.quote.payer).toBe(PAYER);
    expect(json.quote.tokenAmount).toBe("2970415");
    expect(await signerOf(json)).toBe(privateKeyToAccount(KEY).address);
  });

  it.each([
    ["not JSON", "{", 400, "BAD_QR"],
    ["a missing payer", { qrPayload: qrPayload() }, 400, "BAD_QR"],
    ["a bad payer", { ...body, payer: "0x12" }, 400, "BAD_QR"],
    ["a number as amount", { ...body, thbAmount: 100 }, 400, "BAD_QR"],
    ["another QR", { ...body, qrPayload: qrPayload({ proxy: "0066811111111" }) }, 403, "NOT_ALLOWED"],
    ["too much", { ...body, thbAmount: "500" }, 400, "OVER_CAP"],
  ])("rejects %s", async (_, input, status, code) => {
    const res = await post(input);
    expect(res.status).toBe(status);
    expect(await res.json()).toMatchObject({ error: { code } });
  });

  it("refuses a payer on the demo block list and audits the attempt", async () => {
    vi.stubEnv("BLOCKED_ADDRESSES", PAYER.toLowerCase());
    const res = await post(body);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({
      error: { code: "NOT_ALLOWED", message: "This address is on the demo block list" },
    });
    const events = await readAuditEvents(getStore(), 5);
    expect(events[0]).toMatchObject({
      action: "quote",
      status: "blocked",
      reason: "blocked_address",
      address: PAYER,
    });
  });
});
