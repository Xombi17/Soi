import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as postDispute } from "@/app/api/booking/[id]/dispute/route";
import { POST as postEvidence } from "@/app/api/booking/[id]/evidence/route";
import { GET as getStatus } from "@/app/api/booking/[id]/route";
import { GET as getSeller, POST as postSeller } from "@/app/api/booking/[id]/seller/route";
import { GET as getTerms } from "@/app/api/booking/[id]/terms/route";
import { POST as postBooking } from "@/app/api/booking/route";
import { GET as getHealth } from "@/app/api/health/route";
import { GET as getOrder } from "@/app/api/order/[id]/route";
import { POST as postPreview } from "@/app/api/quote/preview/route";
import { POST as postQuote } from "@/app/api/quote/route";
import { POST as postSettle } from "@/app/api/settle/route";
import { requireAccount } from "@/lib/auth";
import { LIMITS } from "@/lib/rate-limit";
import { getAccountStore } from "@/lib/store";

import { createSigner, PROJECT } from "./id-token";

const source = vi.hoisted(() => ({ keys: undefined as unknown }));
vi.mock("@/lib/auth/keys", () => ({ googleKeys: () => source.keys }));
vi.mock("@/lib/rate", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/rate")>()),
  getRate: async () => ({ thbPerUsdc: "33.80", source: "fallback", spreadBps: 40 }),
}));

const AGENT_KEY = "agent-key-".padEnd(40, "0");
const PAYER = "0x000000000000000000000000000000000000bEEF";
const SELLER = "0x000000000000000000000000000000000000dEaD";
const DEMO_QR = "00020101021129370016A000000677010111011300660000000005802TH530376463048956";
const ID = `0x${"ab".repeat(32)}`;
const context = { params: Promise.resolve({ id: ID }) };

let signer: Awaited<ReturnType<typeof createSigner>>;
let verified: string;
let unverified: string;

beforeAll(async () => {
  signer = await createSigner();
  source.keys = signer.keys;
});

beforeEach(async () => {
  delete (globalThis as { ethcmStore?: unknown }).ethcmStore;
  vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] });
  vi.stubEnv("FIREBASE_PROJECT_ID", PROJECT);
  vi.stubEnv("AGENT_API_KEY", AGENT_KEY);
  vi.stubEnv("ALLOWED_QR_OR_WALLETS", `0066000000000,${SELLER}`);
  verified = await signer.sign();
  unverified = await signer.sign({ sub: "uid-new", email_verified: false });
  // The value routes now require the demo traveller check as well as a verified email.
  const accounts = getAccountStore();
  await accounts.set("check:uid-ana", { outcome: "approved", checkedAt: 1 });
  await accounts.set("check:uid-bob", { outcome: "approved", checkedAt: 1 });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

let address = 0;
function request(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://test/api", {
    method: "POST",
    headers: { "x-forwarded-for": `10.1.0.${++address}`, ...headers },
    body: JSON.stringify(body),
  });
}
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

const guarded = [
  {
    name: "POST /api/quote",
    limit: LIMITS.quote,
    open: 200,
    call: (headers?: Record<string, string>) =>
      postQuote(request({ qrPayload: DEMO_QR, thbAmount: "100", payer: PAYER }, headers), undefined),
  },
  {
    name: "POST /api/booking",
    limit: LIMITS.booking,
    open: 200,
    call: (headers?: Record<string, string>) =>
      postBooking(
        request(
          {
            itemRef: "Tour",
            seller: SELLER,
            amountUsdc: "1.00",
            serviceTime: Math.floor(Date.now() / 1000) + 86_400,
          },
          headers,
        ),
        undefined,
      ),
  },
  {
    name: "POST /api/booking/:id/seller",
    limit: LIMITS.seller,
    // Past the guard: the seller agent is off on mock booking.
    open: 403,
    call: (headers?: Record<string, string>) => postSeller(request({}, headers), context),
  },
];

async function answer(res: Response) {
  return { status: res.status, code: (await res.json()).error?.code as string | undefined };
}

describe.each(guarded)("$name", ({ call, open, limit }) => {
  const passed = open === 403 ? { status: 403, code: "NOT_ALLOWED" } : { status: 200 };

  it.each(["", "off"])("needs no token with AUTH_REQUIRED=%j and ignores a bad one", async (value) => {
    vi.stubEnv("AUTH_REQUIRED", value);
    vi.stubEnv("FIREBASE_PROJECT_ID", "");
    expect(await answer(await call())).toMatchObject(passed);
    expect(await answer(await call(bearer("bad.bad.bad")))).toMatchObject(passed);
    expect(await answer(await call({ "x-agent-key": "wrong" }))).toMatchObject(passed);
  });

  it("answers by who asks when the switch is on", async () => {
    vi.stubEnv("AUTH_REQUIRED", "on");
    const refused = { status: 401, code: "UNAUTHENTICATED" };
    expect(await answer(await call())).toEqual(refused);
    expect(await answer(await call(bearer("bad.bad.bad")))).toEqual(refused);
    expect(await answer(await call({ "x-agent-key": `${AGENT_KEY}x` }))).toEqual(refused);
    expect(await answer(await call(bearer(unverified)))).toEqual({
      status: 403,
      code: "EMAIL_NOT_VERIFIED",
    });
    expect(await answer(await call(bearer(verified)))).toMatchObject(passed);
    expect(await answer(await call({ "x-agent-key": AGENT_KEY }))).toMatchObject(passed);
  });

  it("limits one account across addresses, and not the next account", async () => {
    vi.stubEnv("AUTH_REQUIRED", "on");
    for (let i = 0; i < limit; i++) expect((await call(bearer(verified))).status).toBe(open);
    expect(await answer(await call(bearer(verified)))).toEqual({ status: 429, code: "BUSY" });
    const next = await signer.sign({ sub: "uid-bob" });
    expect((await call(bearer(next))).status).toBe(open);
    expect((await call({ "x-agent-key": AGENT_KEY })).status).toBe(open);
  });

  it("refuses a verified account without the demo traveller check", async () => {
    vi.stubEnv("AUTH_REQUIRED", "on");
    const noCheck = await signer.sign({ sub: "uid-no-check" });
    expect(await answer(await call(bearer(noCheck)))).toEqual({ status: 403, code: "NOT_ALLOWED" });
  });

  it("limits the address before it looks at the login", async () => {
    vi.stubEnv("AUTH_REQUIRED", "on");
    const from = { "x-forwarded-for": "8.8.8.8" };
    for (let i = 0; i < limit; i++) expect((await call(from)).status).toBe(401);
    expect((await call(from)).status).toBe(429);
  });
});

describe("requireAccount", () => {
  it("does not read a header when the switch is off", async () => {
    vi.stubEnv("AUTH_REQUIRED", "");
    const req = request({});
    const read = vi.spyOn(req.headers, "get");
    expect(await requireAccount(req)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });

  it("accepts no agent key when none is set", async () => {
    vi.stubEnv("AUTH_REQUIRED", "on");
    vi.stubEnv("AGENT_API_KEY", "");
    await expect(requireAccount(request({}, { "x-agent-key": AGENT_KEY }))).rejects.toMatchObject({
      status: 401,
    });
  });

  it.each([
    ["AGENT_API_KEY", "short-SECRET"],
    ["AUTH_REQUIRED", "yes-SECRET"],
  ])("fails closed on a wrong %s without printing it", async (name, value) => {
    vi.stubEnv("AUTH_REQUIRED", "on");
    vi.stubEnv(name, value);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await guarded[0]!.call({ "x-agent-key": value });
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("SECRET");
    expect(String(log.mock.calls[0]?.[0])).not.toContain("SECRET");
  });
});

describe("open routes with the switch on", () => {
  const get = () => new Request("http://test/api", { headers: { "x-forwarded-for": "9.9.9.9" } });

  it.each<[string, () => Promise<Response>]>([
    ["health", () => getHealth()],
    ["preview", () => postPreview(request({}), undefined)],
    ["settle", () => postSettle(request({}), undefined)],
    ["order", () => getOrder(get(), context)],
    ["booking status", () => getStatus(get(), context)],
    ["terms", () => getTerms(get(), context)],
    ["evidence", () => postEvidence(request({}), context)],
    ["dispute", () => postDispute(request({}), context)],
    ["the seller's answer", () => getSeller(get(), context)],
  ])("%s asks for no login", async (_, call) => {
    vi.stubEnv("AUTH_REQUIRED", "on");
    const res = await call();
    expect(res.status).not.toBe(401);
    expect(JSON.stringify(await res.json())).not.toMatch(/UNAUTHENTICATED|EMAIL_NOT_VERIFIED/);
  });
});
