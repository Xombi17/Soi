import { exportSPKI, type JWTVerifyGetKey } from "jose";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as postDispute } from "@/app/api/booking/[id]/dispute/route";
import { POST as postEvidence } from "@/app/api/booking/[id]/evidence/route";
import { GET as getStatus } from "@/app/api/booking/[id]/route";
import { POST as postSeller } from "@/app/api/booking/[id]/seller/route";
import { GET as getTerms } from "@/app/api/booking/[id]/terms/route";
import { POST as postBooking } from "@/app/api/booking/route";
import { DELETE as deleteMe, GET as getMe, PATCH as patchMe } from "@/app/api/me/route";
import { PUT as putCheck } from "@/app/api/me/traveller-check/route";
import { GET as getOrder } from "@/app/api/order/[id]/route";
import { POST as postQuote } from "@/app/api/quote/route";
import { POST as postSettle } from "@/app/api/settle/route";
import { verifyAppCheck } from "@/lib/auth/app-check";

import { APP_ID, createSigner, PROJECT, PROJECT_NUMBER } from "./id-token";

const source = vi.hoisted(() => ({ login: undefined as unknown, app: undefined as unknown }));
vi.mock("@/lib/auth/keys", () => ({
  googleKeys: () => source.login,
  appCheckKeys: () => source.app,
}));

const NOW = 1_800_000_000;
const now = () => NOW;
const AGENT_KEY = "agent-key-".padEnd(40, "0");
const ID = `0x${"ab".repeat(32)}`;
const context = { params: Promise.resolve({ id: ID }) };
const refused = { code: "APP_NOT_VERIFIED", status: 403 };

let signer: Awaited<ReturnType<typeof createSigner>>;
let other: Awaited<ReturnType<typeof createSigner>>;
beforeAll(async () => {
  signer = await createSigner(now);
  other = await createSigner(now);
  source.login = signer.keys;
  source.app = signer.keys;
});

const verify = (token: string, keys: JWTVerifyGetKey = signer.keys) =>
  verifyAppCheck(token, {
    projectNumber: PROJECT_NUMBER,
    appIds: ["1:other", APP_ID],
    keys,
    now,
  });

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

describe("verifyAppCheck", () => {
  afterEach(() => vi.restoreAllMocks());

  it("takes a token for one of our apps", async () => {
    await expect(verify(await signer.signApp())).resolves.toBeUndefined();
  });

  it.each<[string, Record<string, unknown>]>([
    ["is expired", { exp: NOW - 1 }],
    ["expires now", { exp: NOW }],
    ["has no exp", { exp: undefined }],
    ["is for another project", { aud: ["projects/999"] }],
    ["has no aud", { aud: undefined }],
    ["comes from another issuer", { iss: "https://firebaseappcheck.googleapis.com/999" }],
    ["is a login token's issuer", { iss: `https://securetoken.google.com/${PROJECT}` }],
    ["is for another app", { sub: "1:123456789012:web:ffff" }],
    ["has no sub", { sub: undefined }],
    ["has a list as sub", { sub: [APP_ID] }],
  ])("refuses a token that %s", async (_, claims) => {
    await expect(verify(await signer.signApp(claims))).rejects.toMatchObject(refused);
  });

  it("refuses another key, an unknown kid and another type", async () => {
    await expect(verify(await other.signApp())).rejects.toMatchObject(refused);
    await expect(verify(await signer.signApp({}, { kid: "x" }))).rejects.toMatchObject(refused);
    await expect(verify(await signer.signApp({}, { typ: "at+jwt" }))).rejects.toMatchObject(refused);
  });

  it("refuses alg none and HS256 signed with the public key", async () => {
    const [, payload] = (await signer.signApp()).split(".");
    const unsigned = `${encode({ alg: "none", typ: "JWT" })}.${payload}.`;
    await expect(verify(unsigned)).rejects.toMatchObject(refused);
    const key = new TextEncoder().encode(await exportSPKI(signer.publicKey));
    const forged = await signer.signApp({}, { key, alg: "HS256" });
    await expect(verify(forged)).rejects.toMatchObject(refused);
  });

  it("answers 503 and logs when the keys cannot be fetched", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const token = await signer.signApp();
    const unreachable: JWTVerifyGetKey = () => Promise.reject(new TypeError("fetch failed"));
    await expect(verify(token, unreachable)).rejects.toMatchObject({ code: "BUSY", status: 503 });
    expect(String(log.mock.calls[0]![0])).toContain("could not get Google's signing keys");
    expect(String(log.mock.calls[0]![0])).not.toContain(token);
  });

  it("reads the real keys from the App Check address", async () => {
    const { appCheckKeys } = await vi.importActual<typeof import("@/lib/auth/keys")>("@/lib/auth/keys");
    const fetch = vi.fn(async (_url: unknown) => Response.json(signer.jwks));
    vi.stubGlobal("fetch", fetch);
    await expect(verify(await signer.signApp(), appCheckKeys())).resolves.toBeUndefined();
    expect(String(fetch.mock.calls[0]![0])).toBe("https://firebaseappcheck.googleapis.com/v1/jwks");
    vi.unstubAllGlobals();
  });
});

let address = 0;
function request(method: string, headers: Record<string, string> = {}) {
  return new Request("http://test/api", {
    method,
    headers: { "x-forwarded-for": `10.2.0.${++address}`, ...headers },
    body: method === "GET" || method === "DELETE" ? undefined : "{}",
  });
}

type Call = (headers?: Record<string, string>) => Promise<Response>;

const asking: [string, Call][] = [
  ["POST /api/quote", (h) => postQuote(request("POST", h), undefined)],
  ["POST /api/booking", (h) => postBooking(request("POST", h), undefined)],
  ["POST /api/booking/:id/seller", (h) => postSeller(request("POST", h), context)],
  ["GET /api/me", (h) => getMe(request("GET", h), undefined)],
  ["PATCH /api/me", (h) => patchMe(request("PATCH", h), undefined)],
  ["DELETE /api/me", (h) => deleteMe(request("DELETE", h), undefined)],
  ["PUT /api/me/traveller-check", (h) => putCheck(request("PUT", h), undefined)],
];

const code = async (res: Response) =>
  res.status === 204 ? undefined : ((await res.json()).error?.code as string | undefined);

describe("the switch", () => {
  let good: string;

  beforeEach(async () => {
    delete (globalThis as { ethcmStore?: unknown }).ethcmStore;
    delete (globalThis as { ethcmAccountStore?: unknown }).ethcmAccountStore;
    vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
    vi.stubEnv("APP_CHECK", "on");
    vi.stubEnv("FIREBASE_PROJECT_NUMBER", PROJECT_NUMBER);
    vi.stubEnv("FIREBASE_APP_IDS", APP_ID);
    vi.stubEnv("FIREBASE_PROJECT_ID", PROJECT);
    vi.stubEnv("AGENT_API_KEY", AGENT_KEY);
    good = await signer.signApp();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe.each(asking)("%s", (_, call) => {
    it("refuses a missing or bad token and lets a good one or the agent through", async () => {
      for (const headers of <Record<string, string>[]>[
        {},
        { "x-firebase-appcheck": "not a token" },
        { "x-firebase-appcheck": "a.b.c" },
        { "x-firebase-appcheck": `${"a".repeat(4096)}.b.c` },
        { "x-firebase-appcheck": await signer.signApp({ sub: "1:other" }) },
        { "x-agent-key": `${AGENT_KEY}x` },
      ]) {
        const res = await call(headers);
        expect(res.status).toBe(403);
        expect(await res.json()).toEqual({
          error: { code: "APP_NOT_VERIFIED", message: "this app could not be verified" },
        });
      }
      for (const headers of <Record<string, string>[]>[
        { "X-Firebase-AppCheck": good },
        { "x-agent-key": AGENT_KEY },
      ]) {
        expect(await code(await call(headers))).not.toBe("APP_NOT_VERIFIED");
      }
    });

    it.each(["", "off"])("asks for nothing with APP_CHECK=%j", async (value) => {
      vi.stubEnv("APP_CHECK", value);
      vi.stubEnv("FIREBASE_PROJECT_NUMBER", "");
      vi.stubEnv("FIREBASE_APP_IDS", "");
      expect(await code(await call())).not.toBe("APP_NOT_VERIFIED");
      expect(await code(await call({ "x-firebase-appcheck": "bad.bad.bad" }))).not.toBe(
        "APP_NOT_VERIFIED",
      );
    });
  });

  it("asks before the login", async () => {
    vi.stubEnv("AUTH_REQUIRED", "on");
    const bad = await postQuote(request("POST"), undefined);
    expect(await code(bad)).toBe("APP_NOT_VERIFIED");
    const next = await postQuote(request("POST", { "x-firebase-appcheck": good }), undefined);
    expect(await code(next)).toBe("UNAUTHENTICATED");
  });

  it.each<[string, () => Promise<Response>]>([
    ["settle", () => postSettle(request("POST"), undefined)],
    ["order", () => getOrder(request("GET"), context)],
    ["booking status", () => getStatus(request("GET"), context)],
    ["terms", () => getTerms(request("GET"), context)],
    ["evidence", () => postEvidence(request("POST"), context)],
    ["dispute", () => postDispute(request("POST"), context)],
  ])("is never asked for by %s", async (_, call) => {
    expect(await code(await call())).not.toBe("APP_NOT_VERIFIED");
  });
});
