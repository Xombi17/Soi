import { exportSPKI, type JWTVerifyGetKey } from "jose";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { googleKeys } from "@/lib/auth/keys";
import { verifyIdToken } from "@/lib/auth/token";

import { createSigner, KID, PROJECT } from "./id-token";

const NOW = 1_800_000_000;
const now = () => NOW;

let signer: Awaited<ReturnType<typeof createSigner>>;
let other: Awaited<ReturnType<typeof createSigner>>;
beforeAll(async () => {
  signer = await createSigner(now);
  other = await createSigner(now);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const verify = (token: string, keys: JWTVerifyGetKey = signer.keys) =>
  verifyIdToken(token, { projectId: PROJECT, keys, now });
const refused = { code: "UNAUTHENTICATED", status: 401, message: "log in again" };
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

describe("verifyIdToken", () => {
  it("returns who the token names", async () => {
    const token = await signer.sign({ name: "Ana" });
    expect(await verify(token)).toEqual({
      uid: "uid-ana",
      email: "ana@example.com",
      emailVerified: true,
      name: "Ana",
    });
  });

  it.each([false, "true", 1, undefined])("does not treat email_verified %j as verified", async (value) => {
    const token = await signer.sign({ email_verified: value });
    expect((await verify(token)).emailVerified).toBe(false);
  });

  it("gives null for a missing email and name", async () => {
    const token = await signer.sign({ email: undefined });
    expect(await verify(token)).toMatchObject({ email: null, name: null });
  });

  it("allows 60 s of clock difference on iat and auth_time", async () => {
    const token = await signer.sign({ iat: NOW + 60, auth_time: NOW + 60 });
    await expect(verify(token)).resolves.toMatchObject({ uid: "uid-ana" });
  });

  it.each<[string, Record<string, unknown>]>([
    ["is expired", { exp: NOW - 1 }],
    ["expires now", { exp: NOW }],
    ["has no exp", { exp: undefined }],
    ["is for another project's audience", { aud: "other-project" }],
    ["comes from another project's issuer", { iss: "https://securetoken.google.com/other-project" }],
    ["has no sub", { sub: undefined }],
    ["has an empty sub", { sub: "" }],
    ["has a number as sub", { sub: 7 }],
    ["has a sub that could reach another key", { sub: "uid:ana" }],
    ["has a sub over 128 characters", { sub: "a".repeat(129) }],
    ["has no iat", { iat: undefined }],
    ["was issued in the future", { iat: NOW + 61 }],
    ["has no auth_time", { auth_time: undefined }],
    ["has a future auth_time", { auth_time: NOW + 61 }],
    ["has text as auth_time", { auth_time: "1" }],
  ])("refuses a token that %s", async (_, claims) => {
    await expect(verify(await signer.sign(claims))).rejects.toMatchObject(refused);
  });

  it("refuses a token signed with another key", async () => {
    await expect(verify(await other.sign())).rejects.toMatchObject(refused);
  });

  it("refuses an unknown kid", async () => {
    const token = await signer.sign({}, { kid: "someone-else" });
    await expect(verify(token)).rejects.toMatchObject(refused);
  });

  it("refuses alg none", async () => {
    const [, payload] = (await signer.sign()).split(".");
    const header = encode({ alg: "none", kid: KID });
    for (const token of [`${header}.${payload}.`, `${header}.${payload}.c2ln`]) {
      await expect(verify(token)).rejects.toMatchObject(refused);
    }
  });

  it("refuses HS256 signed with the public key", async () => {
    const key = new TextEncoder().encode(await exportSPKI(signer.publicKey));
    const token = await signer.sign({}, { key, alg: "HS256" });
    await expect(verify(token)).rejects.toMatchObject(refused);
  });

  it("refuses an altered payload", async () => {
    const [header, , signature] = (await signer.sign()).split(".");
    const [, payload] = (await signer.sign({ sub: "uid-bob" })).split(".");
    await expect(verify(`${header}.${payload}.${signature}`)).rejects.toMatchObject(refused);
  });

  it.each(["", "a.b.c", "not a token"])("refuses %j", async (token) => {
    await expect(verify(token)).rejects.toMatchObject(refused);
  });
});

// The real remote key set, with only the network replaced.
describe("Google's keys", () => {
  const unavailable = { code: "BUSY", status: 503 };

  it.each<[string, () => Promise<Response>]>([
    ["the request fails", () => Promise.reject(new TypeError("fetch failed"))],
    ["the answer is a 500", async () => new Response("no", { status: 500 })],
    ["the answer is not JSON", async () => new Response("<html>")],
    ["the answer holds no keys", async () => Response.json({})],
  ])("answers 503, not 401, and logs when %s", async (_, answer) => {
    vi.stubGlobal("fetch", vi.fn(answer));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const token = await signer.sign();

    await expect(verify(token, googleKeys())).rejects.toMatchObject(unavailable);
    expect(log).toHaveBeenCalledTimes(1);
    const text = String(log.mock.calls[0]![0]);
    expect(text).toContain("could not get Google's signing keys");
    expect(text).not.toContain(token);
    expect(text).not.toContain(token.split(".")[2]);
  });

  it("are read from the securetoken address and used", async () => {
    const fetch = vi.fn(async (_url: unknown) => Response.json(signer.jwks));
    vi.stubGlobal("fetch", fetch);

    await expect(verify(await signer.sign(), googleKeys())).resolves.toMatchObject({ uid: "uid-ana" });
    expect(String(fetch.mock.calls[0]![0])).toBe(
      "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
    );
  });
});
