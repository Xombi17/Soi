import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { isTravellerCheckApproved } from "@/lib/account";
import { requireApprovedCustomer } from "@/lib/compliance";
import { getAccountStore } from "@/lib/store";
import { createMemoryStore } from "@/lib/store/memory";

import { createSigner, PROJECT } from "./id-token";

const source = vi.hoisted(() => ({ keys: undefined as unknown }));
vi.mock("@/lib/auth/keys", () => ({ googleKeys: () => source.keys }));

const globals = globalThis as { ethcmStore?: unknown; ethcmAccountStore?: unknown };
let signer: Awaited<ReturnType<typeof createSigner>>;
let verified: string;

beforeAll(async () => {
  signer = await createSigner();
  source.keys = signer.keys;
});

beforeEach(async () => {
  delete globals.ethcmStore;
  delete globals.ethcmAccountStore;
  vi.stubEnv("FIREBASE_PROJECT_ID", PROJECT);
  vi.stubEnv("AUTH_REQUIRED", "on");
  vi.stubEnv("APP_CHECK", "off");
  vi.stubEnv("CHAIN_MODE", "mock");
  vi.stubEnv("BOOKING_MODE", "mock");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", undefined);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);
  verified = await signer.sign();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function request(token?: string) {
  return new Request("http://test/api", {
    headers: {
      "x-forwarded-for": "10.2.0.1",
      ...(token && { authorization: `Bearer ${token}` }),
    },
  });
}

describe("isTravellerCheckApproved", () => {
  it("accepts only an approved simulated outcome", async () => {
    const store = createMemoryStore();
    expect(await isTravellerCheckApproved(store, "uid-a")).toBe(false);
    for (const outcome of ["pending", "expired", "mismatch"] as const) {
      await store.set("check:uid-a", { outcome, checkedAt: 1 });
      expect(await isTravellerCheckApproved(store, "uid-a")).toBe(false);
    }
    await store.set("check:uid-a", { outcome: "approved", checkedAt: 1 });
    expect(await isTravellerCheckApproved(store, "uid-a")).toBe(true);
  });
});

describe("requireApprovedCustomer (demo gate)", () => {
  it("returns the account after login, verified email and an approved traveller check", async () => {
    await getAccountStore().set("check:uid-ana", { outcome: "approved", checkedAt: 1 });
    const who = await requireApprovedCustomer(request(verified));
    expect(who?.uid).toBe("uid-ana");
  });

  it("refuses a verified account with no approved check", async () => {
    await expect(requireApprovedCustomer(request(verified))).rejects.toMatchObject({
      code: "NOT_ALLOWED",
      status: 403,
    });
  });

  it("refuses pending checks and unverified emails before checking the outcome", async () => {
    await getAccountStore().set("check:uid-ana", { outcome: "pending", checkedAt: 1 });
    await expect(requireApprovedCustomer(request(verified))).rejects.toMatchObject({
      code: "NOT_ALLOWED",
      status: 403,
    });
    const unverified = await signer.sign({ sub: "uid-unverified", email_verified: false });
    await expect(requireApprovedCustomer(request(unverified))).rejects.toMatchObject({
      code: "EMAIL_NOT_VERIFIED",
      status: 403,
    });
  });

  it("does not require auth when AUTH_REQUIRED is off", async () => {
    vi.stubEnv("AUTH_REQUIRED", "off");
    const req = request("bad.bad.bad");
    expect(await requireApprovedCustomer(req)).toBeNull();
  });
});
