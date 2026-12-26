import type { ActivityBooking, ActivityBridge, ActivityPayment, ActivityResponse, LinkedWallet, WalletChallengeResponse } from "@ethcm/api";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as activityGetRaw } from "@/app/api/activity/route";
import { GET as exportGetRaw } from "@/app/api/activity/export/route";
import { POST as syncPostRaw } from "@/app/api/activity/sync/route";
import { DELETE as meDeleteRaw } from "@/app/api/me/route";
import { POST as challengePostRaw } from "@/app/api/me/wallets/challenge/route";
import { DELETE as walletsDeleteRaw, GET as walletsGetRaw, POST as walletsPostRaw } from "@/app/api/me/wallets/route";
import { recordBookingActivity, recordOrderActivity } from "@/lib/activity";
import type { StoredOrder } from "@/lib/quote";
import { getAccountStore, getStore } from "@/lib/store";
import { createMemoryStore } from "@/lib/store/memory";

import { createSigner, PROJECT } from "./id-token";

type Handler = (req: Request) => Promise<Response>;
const activityGet = activityGetRaw as unknown as Handler;
const exportGet = exportGetRaw as unknown as Handler;
const syncPost = syncPostRaw as unknown as Handler;
const meDelete = meDeleteRaw as unknown as Handler;
const challengePost = challengePostRaw as unknown as Handler;
const walletsDelete = walletsDeleteRaw as unknown as Handler;
const walletsGet = walletsGetRaw as unknown as Handler;
const walletsPost = walletsPostRaw as unknown as Handler;

const source = vi.hoisted(() => ({ keys: undefined as unknown }));
vi.mock("@/lib/auth/keys", () => ({ googleKeys: () => source.keys }));

const globals = globalThis as { ethcmStore?: unknown; ethcmAccountStore?: unknown; ethcmBookingStore?: unknown; ethcmMockChain?: unknown };
let signer: Awaited<ReturnType<typeof createSigner>>;
let ana: string;
let bob: string;

const hex = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as const;
const wallet = privateKeyToAccount(generatePrivateKey());
const otherWallet = privateKeyToAccount(generatePrivateKey());

beforeAll(async () => {
  signer = await createSigner();
  source.keys = signer.keys;
});

beforeEach(async () => {
  delete globals.ethcmStore;
  delete globals.ethcmAccountStore;
  delete globals.ethcmBookingStore;
  delete globals.ethcmMockChain;
  vi.stubEnv("FIREBASE_PROJECT_ID", PROJECT);
  vi.stubEnv("AUTH_REQUIRED", "off");
  vi.stubEnv("APP_CHECK", "off");
  vi.stubEnv("CHAIN_MODE", "mock");
  vi.stubEnv("BOOKING_MODE", "mock");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", undefined);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);
  ana = await signer.sign();
  bob = await signer.sign({ sub: "uid-bob", email: "bob@example.com" });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

let address = 0;
function request(path: string, method = "GET", token?: string, body?: unknown) {
  return new Request(`http://test${path}`, {
    method,
    headers: {
      "x-forwarded-for": `10.9.0.${++address}`,
      ...(token && { authorization: `Bearer ${token}` }),
      ...(body !== undefined && { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function challenge(token: string, who = wallet): Promise<WalletChallengeResponse> {
  const res = await challengePost(request("/api/me/wallets/challenge", "POST", token, { address: who.address }));
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  return (await res.json()) as WalletChallengeResponse;
}

async function link(token: string, who = wallet, by = who): Promise<LinkedWallet[]> {
  const next = await challenge(token, who);
  const signature = await by.signMessage({ message: next.message });
  const res = await walletsPost(request("/api/me/wallets", "POST", token, { nonce: next.nonce, signature }));
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  return ((await res.json()) as { wallets: LinkedWallet[] }).wallets;
}

async function wallets(token: string): Promise<LinkedWallet[]> {
  const res = await walletsGet(request("/api/me/wallets", "GET", token));
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  return ((await res.json()) as { wallets: LinkedWallet[] }).wallets;
}

function order(id: `0x${string}`, payer = wallet.address): StoredOrder {
  return {
    quote: {
      orderId: id,
      payer,
      qrCommitment: hex(99),
      thbSatang: "10000",
      tokenAmount: "2970415",
      expiry: "1800000120",
    },
    salt: hex(98),
    rate: { thbPerUsdc: "33.80", source: "coinbase", spreadBps: 40 },
    maskedId: "****0000",
  };
}

async function page(token: string, query = ""): Promise<ActivityResponse> {
  const res = await activityGet(request(`/api/activity${query}`, "GET", token));
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  return (await res.json()) as ActivityResponse;
}

describe("wallet linking", () => {
  it("requires login", async () => {
    const res = await walletsGet(request("/api/me/wallets", "GET"));
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("links a wallet only with a valid personal_sign signature", async () => {
    const next = await challenge(ana);
    expect(next.message).toContain("Account: uid-ana");
    expect(next.message).toContain(`Wallet: ${wallet.address}`);

    const wrong = await otherWallet.signMessage({ message: next.message });
    const refused = await walletsPost(request("/api/me/wallets", "POST", ana, { nonce: next.nonce, signature: wrong }));
    expect(refused.status).toBe(403);
    expect((await refused.json()).error.code).toBe("NOT_ALLOWED");

    const linked = await link(ana);
    expect(linked.map((w) => w.address)).toEqual([wallet.address]);
    expect(await wallets(ana)).toEqual(linked);
    // No owner uid or message leaks in the wallet listing.
    expect(JSON.stringify(await wallets(ana))).not.toContain("uid-ana");
  });

  it("refuses the same wallet for a second account and unlinks cleanly", async () => {
    expect((await link(ana)).map((w) => w.address)).toEqual([wallet.address]);

    const second = await challenge(bob);
    const signature = await wallet.signMessage({ message: second.message });
    const conflict = await walletsPost(request("/api/me/wallets", "POST", bob, { nonce: second.nonce, signature }));
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).error.code).toBe("NOT_ALLOWED");

    const removed = await walletsDelete(request("/api/me/wallets", "DELETE", ana, { address: wallet.address }));
    expect(removed.status).toBe(200);
    expect(((await removed.json()) as { wallets: LinkedWallet[] }).wallets).toEqual([]);
    expect((await link(bob)).map((w) => w.address)).toEqual([wallet.address]);
  });

  it("rejects an expired or tampered challenge", async () => {
    const next = await challenge(ana);
    const signature = await wallet.signMessage({ message: next.message });
    const flipped = `${signature.slice(0, 10)}${signature[10] === "0" ? "1" : "0"}${signature.slice(11)}`;
    const altered = await walletsPost(request("/api/me/wallets", "POST", ana, { nonce: next.nonce, signature: flipped }));
    expect(altered.status).toBe(403);
    const missing = await walletsPost(request("/api/me/wallets", "POST", ana, { nonce: "f".repeat(32), signature }));
    expect(missing.status).toBe(400);
  });
});

describe("server-backed activity", () => {
  it("lists orders, bookings and bridge rows for linked wallets, paginated and without uid", async () => {
    await link(ana);
    const store = getStore();
    const newer = hex(2);
    const older = hex(3);
    const booking: ActivityBooking = {
      kind: "booking", id: hex(4), createdAt: 1_800_000_050_000, itemRef: "Cooking class",
      seller: otherWallet.address, amount: "3000000", serviceTime: "1800086400", acceptDeadline: "1800003600",
      complaintWindow: "3600", termsHash: hex(5),
    };
    const bridgeTx = hex(6);
    await recordOrderActivity(store, {
      uid: "uid-ana",
      order: { quote: order(newer).quote, rate: { thbPerUsdc: "33.80" }, maskedId: "****1111" },
      createdAt: 1_800_000_200_000,
    });
    // No uid, only the payer wallet: the linked address index must find it.
    await recordOrderActivity(store, {
      order: { quote: order(older).quote, rate: { thbPerUsdc: "33.80" }, maskedId: "****2222" },
      createdAt: 1_800_000_100_000,
    });
    await recordBookingActivity(store, { uid: "uid-ana", booking });
    const bridge: ActivityBridge = {
      kind: "bridge", id: bridgeTx, createdAt: 1_800_000_050_000, updatedAt: 1_800_000_060_000,
      sender: wallet.address, ethWei: "1000000000000000", status: "paid", tusdOut: "1577000", payoutTxHash: hex(7),
    };
    await store.set(`bridge:request:${bridgeTx}`, {
      sourceTx: bridgeTx, sender: wallet.address, ethWei: bridge.ethWei, status: "paid", tusdOut: bridge.tusdOut,
      payoutTxHash: bridge.payoutTxHash, createdAt: 1_800_000_050, updatedAt: 1_800_000_060,
    });
    await store.lpush(`bridge:history:${wallet.address.toLowerCase()}`, bridgeTx);

    const first = await page(ana, "?limit=2");
    expect(first.items.map((item) => item.kind)).toEqual(["payment", "payment"]);
    expect(first.items[0]).toMatchObject({ kind: "payment", id: newer, maskedId: "****1111", status: "quoted" });
    expect(first.nextCursor).toEqual(expect.any(String));
    expect(JSON.stringify(first)).not.toContain("uid-ana");

    const second = await page(ana, `?limit=2&cursor=${encodeURIComponent(first.nextCursor!)}`);
    expect(second.items.map((item) => item.kind).sort()).toEqual(["booking", "bridge"]);
    expect(second.items.find((item) => item.kind === "booking")).toMatchObject({ id: booking.id, itemRef: "Cooking class" });
    expect(second.items.find((item) => item.kind === "bridge")).toMatchObject({ id: bridgeTx, status: "paid", sender: wallet.address });
    expect(second.nextCursor).toBeNull();

    const ids = [...first.items, ...second.items].map((item) => item.id);
    expect(new Set(ids).size).toBe(4);

    const invalid = await activityGet(request("/api/activity?limit=0", "GET", ana));
    expect(invalid.status).toBe(400);
    const badCursor = await activityGet(request("/api/activity?cursor=not-a-cursor", "GET", ana));
    expect(badCursor.status).toBe(400);
  });

  it("syncs old local orders only when the payer wallet is linked", async () => {
    await link(ana);
    const store = getStore();
    const mine = hex(10);
    const theirs = hex(11);
    await store.set(`order:${mine}`, order(mine));
    await store.set(`order:${theirs}`, order(theirs, otherWallet.address));
    const res = await syncPost(request("/api/activity/sync", "POST", ana, { orderIds: [mine, theirs, hex(12)] }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ orders: 1, bookings: 0, linkedWallets: [wallet.address] });
    expect((await page(ana)).items).toMatchObject([{ kind: "payment", id: mine }]);
  });

  it("exports CSV with spreadsheet-formula protection", async () => {
    await link(ana);
    const store = getStore();
    await recordOrderActivity(store, {
      uid: "uid-ana",
      order: { quote: order(hex(20)).quote, rate: { thbPerUsdc: "33.80" }, maskedId: "****3333" },
      createdAt: 1_800_000_000_000,
    });
    await recordBookingActivity(store, {
      uid: "uid-ana",
      booking: {
        kind: "booking", id: hex(21), createdAt: 1_800_000_010_000, itemRef: "=SUM(A1:A2)",
        seller: otherWallet.address, amount: "3000000", serviceTime: "1800086400", acceptDeadline: "1800003600",
        complaintWindow: "3600", termsHash: hex(22),
      },
    });
    const res = await exportGet(request("/api/activity/export", "GET", ana));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-type")).toContain("text/csv");
    const csv = await res.text();
    expect(csv.split("\r\n")[0]).toContain('"kind","id","date","status"');
    expect(csv).toContain('"Quick Pay"');
    expect(csv).toContain("\"'=SUM(A1:A2)\"");
    expect(csv).toContain(`"${wallet.address}"`);
    // The booking is still unoffered on the mock chain.
    expect(csv).toContain('"none"');
  });

  it("removes wallet links and uid indexes when an account is deleted", async () => {
    await link(ana);
    const store = getStore();
    await recordOrderActivity(store, {
      uid: "uid-ana",
      order: { quote: order(hex(30)).quote, rate: { thbPerUsdc: "33.80" }, maskedId: "****4444" },
      createdAt: 1_800_000_000_000,
    });
    const removed = await meDelete(request("/api/me", "DELETE", ana));
    expect(removed.status).toBe(204);
    await expect(getAccountStore().get("wallet:owner:" + wallet.address.toLowerCase())).resolves.toBeNull();
    expect(await link(bob)).toMatchObject([{ address: wallet.address }]);
  });
});
