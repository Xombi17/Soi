import type { Account } from "@ethcm/api";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { DELETE, GET, PATCH } from "@/app/api/me/route";
import { PUT } from "@/app/api/me/traveller-check/route";
import { readAccount } from "@/lib/account";
import { getAccountStore } from "@/lib/store";
import { createMemoryStore } from "@/lib/store/memory";

import { createSigner, PROJECT } from "./id-token";

const source = vi.hoisted(() => ({ keys: undefined as unknown }));
vi.mock("@/lib/auth/keys", () => ({ googleKeys: () => source.keys }));

const globals = globalThis as { ethcmStore?: unknown; ethcmAccountStore?: unknown };
let signer: Awaited<ReturnType<typeof createSigner>>;
let ana: string;
let bob: string;
let logs: unknown[][];

beforeAll(async () => {
  signer = await createSigner();
  source.keys = signer.keys;
});

beforeEach(async () => {
  delete globals.ethcmStore;
  delete globals.ethcmAccountStore;
  vi.stubEnv("FIREBASE_PROJECT_ID", PROJECT);
  ana = await signer.sign();
  bob = await signer.sign({ sub: "uid-bob", email: "bob@example.com" });
  logs = [];
  for (const level of ["log", "info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void logs.push(args));
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

let address = 0;
function request(method: string, token?: string, body?: unknown, headers: Record<string, string> = {}) {
  return new Request("http://test/api/me", {
    method,
    headers: {
      "x-forwarded-for": `10.0.0.${++address}`,
      ...(token && { authorization: `Bearer ${token}` }),
      ...headers,
    },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

const get = (token?: string) => GET(request("GET", token), undefined);
const rename = (token: string, body: unknown) => PATCH(request("PATCH", token, body), undefined);
const check = (token: string, body: unknown) => PUT(request("PUT", token, body), undefined);
const remove = (token: string) => DELETE(request("DELETE", token), undefined);
const account = async (res: Response) => {
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  return (await res.json()) as Account;
};

async function refusal(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(res.headers.get("www-authenticate")).toBe(status === 401 ? "Bearer" : null);
  const body = await res.json();
  expect(body.error.code).toBe(code);
  return body.error.message as string;
}

describe("/api/me", () => {
  it("makes the profile on the first call", async () => {
    const before = Math.floor(Date.now() / 1000);
    const first = await account(await get(ana));
    expect(first).toEqual({
      uid: "uid-ana",
      email: "ana@example.com",
      emailVerified: true,
      name: null,
      travellerCheck: null,
      createdAt: expect.any(Number),
    });
    expect(first.createdAt).toBeGreaterThanOrEqual(before);
    expect(await account(await get(ana))).toEqual(first);
    expect(await getAccountStore().get("account:uid-ana")).toEqual({
      createdAt: first.createdAt,
      name: null,
    });
  });

  it("serves a person whose email is not verified yet", async () => {
    const token = await signer.sign({ email_verified: false });
    expect(await account(await get(token))).toMatchObject({ emailVerified: false });
  });

  it("makes one profile from two first calls at once", async () => {
    let time = 1000;
    const deps = { store: createMemoryStore(), now: () => time++ };
    const who = { uid: "uid-ana", email: null, emailVerified: true, name: null };
    const set = vi.spyOn(deps.store, "set");

    const [a, b] = await Promise.all([readAccount(deps, who), readAccount(deps, who)]);

    expect(a.createdAt).toBe(b.createdAt);
    expect(await Promise.all(set.mock.results.map((r) => r.value))).toEqual([true, false]);
  });

  it("shows the token's name until one is stored", async () => {
    const token = await signer.sign({ name: "  Ana From Google " });
    expect((await account(await get(token))).name).toBe("Ana From Google");
    expect((await account(await rename(token, { name: "Ana" }))).name).toBe("Ana");
    expect((await account(await get(token))).name).toBe("Ana");
  });

  it.each(["a\nb", "a\u202Eb", "x".repeat(81), " "])("does not show the token's name %j", async (name) => {
    expect((await account(await get(await signer.sign({ name })))).name).toBeNull();
  });

  it("stores a trimmed name of up to 80 characters", async () => {
    const name = "น".repeat(80);
    const res = await account(await rename(ana, { name: `  ${name}  ` }));
    expect(res.name).toBe(name);
    expect(await getAccountStore().get("account:uid-ana")).toMatchObject({ name });
  });

  it.each<[string, unknown]>([
    ["an empty name", { name: "" }],
    ["only spaces", { name: "   " }],
    ["81 characters", { name: "SECRETNAME".repeat(9) }],
    ["a line break", { name: "SECRETNAME\nSECRETNAME" }],
    ["a bidi mark", { name: "SECRETNAME\u202E" }],
    ["a number", { name: 7 }],
    ["no name", {}],
    ["an unknown field", { name: "Ana", uid: "uid-bob" }],
    ["no JSON", "SECRETNAME"],
    ["a huge body", { name: "SECRETNAME".repeat(2000) }],
  ])("refuses %s without repeating it", async (_, body) => {
    const message = await refusal(await rename(ana, body), 400, "INVALID_ACCOUNT");
    expect(message).not.toContain("SECRETNAME");
  });

  it.each(["approved", "pending", "expired", "mismatch"])("records the outcome %s", async (outcome) => {
    const res = await account(await check(ana, { outcome }));
    expect(res.travellerCheck).toEqual({ outcome, checkedAt: expect.any(Number), simulated: true });
    expect(await account(await get(ana))).toEqual(res);
  });

  it.each<[string, unknown]>([
    ["another outcome", { outcome: "rejected" }],
    ["no outcome", {}],
    ["a photo beside it", { outcome: "approved", photo: "data" }],
    ["a claim to be real", { outcome: "approved", simulated: false }],
  ])("refuses %s", async (_, body) => {
    await refusal(await check(ana, body), 400, "INVALID_ACCOUNT");
    expect((await account(await get(ana))).travellerCheck).toBeNull();
  });

  it("never lets one person read or change another's profile", async () => {
    await rename(ana, { name: "Ana" });
    await check(ana, { outcome: "approved" });

    const other = await account(await get(bob));
    expect(other).toMatchObject({ uid: "uid-bob", name: null, travellerCheck: null });
    await rename(bob, { name: "Bob" });
    await check(bob, { outcome: "mismatch" });
    expect((await remove(bob)).status).toBe(204);

    expect(await account(await get(ana))).toMatchObject({
      name: "Ana",
      travellerCheck: { outcome: "approved" },
    });
  });

  it("removes the profile and the check on delete", async () => {
    await rename(ana, { name: "Ana" });
    await check(ana, { outcome: "approved" });

    const res = await remove(ana);

    expect(res.status).toBe(204);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toBe("");
    expect(await getAccountStore().get("account:uid-ana")).toBeNull();
    expect(await getAccountStore().get("check:uid-ana")).toBeNull();
  });

  const methods: [string, (headers: Record<string, string>) => Promise<Response>][] = [
    ["GET", (h) => GET(request("GET", undefined, undefined, h), undefined)],
    ["PATCH", (h) => PATCH(request("PATCH", undefined, { name: "x" }, h), undefined)],
    ["PUT", (h) => PUT(request("PUT", undefined, { outcome: "approved" }, h), undefined)],
    ["DELETE", (h) => DELETE(request("DELETE", undefined, undefined, h), undefined)],
  ];

  it.each(methods)("%s needs a login, with the switch off too", async (_, call) => {
    vi.stubEnv("AUTH_REQUIRED", "off");
    vi.stubEnv("AGENT_API_KEY", "k".repeat(32));
    await refusal(await call({}), 401, "UNAUTHENTICATED");
    // The agent key stands for no person.
    await refusal(await call({ "x-agent-key": "k".repeat(32) }), 401, "UNAUTHENTICATED");
  });

  it.each([
    ["another scheme", "Basic dXNlcjpwYXNz"],
    ["no token", "Bearer "],
    ["no scheme", "a.b.c"],
    ["two tokens", "Bearer a.b.c d.e.f"],
    ["a token over 4 KB", `Bearer ${"a".repeat(4096)}.b.c`],
  ])("refuses %s before any other work", async (_, authorization) => {
    // Without a project id, any later step would fail with a 500.
    vi.stubEnv("FIREBASE_PROJECT_ID", "");
    await refusal(await GET(request("GET", undefined, undefined, { authorization }), undefined), 401, "UNAUTHENTICATED");
  });

  it("keeps a server fault private and uncached", async () => {
    vi.stubEnv("FIREBASE_PROJECT_ID", "");
    await refusal(await get(ana), 500, "CHAIN_ERROR");
    expect(String(logs[0]?.[0])).toContain("FIREBASE_PROJECT_ID must be set");
  });

  it("allows 60 requests a minute from one address", async () => {
    vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] });
    try {
      const call = () => GET(request("GET", undefined, undefined, { "x-forwarded-for": "7.7.7.7" }), undefined);
      for (let i = 0; i < 60; i++) expect((await call()).status).toBe(401);
      await refusal(await call(), 429, "BUSY");
    } finally {
      vi.useRealTimers();
    }
  });

  it("puts no token or email in a log or an error", async () => {
    const expired = await signer.sign({ exp: 1 });
    const messages = [
      await refusal(await get(expired), 401, "UNAUTHENTICATED"),
      await refusal(await rename(ana, { name: "" }), 400, "INVALID_ACCOUNT"),
    ];
    vi.stubEnv("FIREBASE_PROJECT_ID", "");
    messages.push(await refusal(await get(ana), 500, "CHAIN_ERROR"));

    const seen = JSON.stringify([messages, logs]);
    for (const secret of [ana, expired, ana.split(".")[2]!, "ana@example.com"]) {
      expect(seen).not.toContain(secret);
    }
  });
});
