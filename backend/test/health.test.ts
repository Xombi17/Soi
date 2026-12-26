import { getAddress, type Hex, padHex, toFunctionSelector, toHex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/health/route";
import { getChain } from "@/lib/chain";

import { createFakeUpstash } from "./fake-upstash";

const TREASURY = getAddress(`0x${"7a".repeat(20)}`);

const OTHER_ADDRESS = getAddress(`0x${"9b".repeat(20)}`);

type Rpc = {
  chainId?: number;
  code?: string;
  down?: boolean;
  silent?: boolean;
  /** What the contract names, when not the account of the key in the settings. */
  operator?: Hex;
  signer?: Hex;
  reads?: "answer" | "silent" | "revert";
  balance?: bigint | "silent" | "revert";
  redisDown?: boolean;
  redisSilent?: boolean;
  /** How long the chain id and code take to arrive. */
  slowMs?: number;
};

/** Live settings, with `fetch` answering as the RPC. */
function liveRpc({
  chainId = 10,
  code = "0x6001",
  down,
  silent,
  operator,
  signer,
  reads = "answer",
  balance = 1n,
  redisDown,
  redisSilent,
  slowMs,
}: Rpc = {}) {
  const operatorKey = generatePrivateKey();
  const signerKey = generatePrivateKey();
  vi.stubEnv("CHAIN_MODE", "live");
  vi.stubEnv("TREASURY_ADDRESS", TREASURY);
  vi.stubEnv("TREASURY_CHAIN_ID", undefined);
  vi.stubEnv("OPTIMISM_RPC_URL", "https://rpc.invalid");
  vi.stubEnv("OPERATOR_KEY", operatorKey);
  vi.stubEnv("QUOTE_SIGNER_KEY", signerKey);
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "redis-test-token");
  const redis = createFakeUpstash(() => 1000);
  const operatorAddress = privateKeyToAccount(operatorKey).address;
  const getters: Record<Hex, Hex> = {
    [toFunctionSelector("operator()")]: operator ?? operatorAddress,
    [toFunctionSelector("quoteSigner()")]: signer ?? privateKeyToAccount(signerKey).address,
  };
  const never = () => new Promise<Response>(() => {});
  const methods: string[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    if (url.startsWith("https://redis.invalid")) {
      if (redisDown) return Response.json({ error: "invalid redis-test-token" }, { status: 401 });
      if (redisSilent) return never();
      return redis.fetch(url, init);
    }
    if (down) throw new TypeError("fetch failed");
    if (silent) return never();
    const { id, method, params } = JSON.parse(init.body as string);
    methods.push(method);
    const reply = (body: object) => Response.json({ jsonrpc: "2.0", id, ...body });

    if (method === "eth_call") {
      const [{ to, data }] = params;
      expect(getAddress(to)).toBe(TREASURY);
      if (reads === "silent") return never();
      if (reads === "revert") return reply({ error: { code: 3, message: "execution reverted" } });
      const holder = getters[data as Hex];
      expect(holder).toBeDefined();
      return reply({ result: padHex(holder!, { size: 32 }) });
    }
    if (method === "eth_getBalance") {
      expect(getAddress(params[0])).toBe(operatorAddress);
      if (balance === "silent") return never();
      if (balance === "revert") return reply({ error: { code: 3, message: "execution reverted" } });
      return reply({ result: toHex(balance) });
    }
    if (slowMs) await new Promise((resolve) => setTimeout(resolve, slowMs));
    if (method === "eth_getCode") expect(getAddress(params[0])).toBe(TREASURY);
    return reply({ result: method === "eth_chainId" ? toHex(chainId) : code });
  });
  vi.stubGlobal("fetch", fetch);
  return { fetch, methods, operatorKey, signerKey, redis };
}

/** Catches the server's log, which is where the reason for a 503 goes. */
function serverLog() {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  return () => spy.mock.calls.flat().join("\n");
}

function expectNoKey(log: string, ...keys: string[]) {
  for (const key of keys) expect(log.toLowerCase()).not.toContain(key.slice(2).toLowerCase());
}

const notOk = { ok: false, chain: 10, contract: TREASURY, mode: "live" };

describe("GET /api/health", () => {
  afterEach(() => {
    delete (globalThis as { ethcmHealth?: unknown }).ethcmHealth;
    delete (globalThis as { ethcmLiveChain?: unknown }).ethcmLiveChain;
    delete (globalThis as { ethcmStore?: unknown }).ethcmStore;
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([undefined, "mock"])("reports the mock chain for CHAIN_MODE=%j", async (value) => {
    vi.stubEnv("CHAIN_MODE", value);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      chain: 10,
      contract: "0x1111111111111111111111111111111111111111",
      mode: "mock",
    });
  });

  it("is ok when the chain, contract, keys, operator balance and Redis are ready", async () => {
    const { methods, redis } = liveRpc();
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, chain: 10, contract: TREASURY, mode: "live" });
    expect(methods.filter((m) => m === "eth_call")).toHaveLength(2);
    expect(methods).toContain("eth_getBalance");
    expect(redis.commands).toEqual([["get", `live:10:${TREASURY.toLowerCase()}:health:probe`]]);
  });

  it("is 503 when live Redis settings are missing", async () => {
    const log = serverLog();
    liveRpc();
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual(notOk);
    expect(log()).toContain("live mode needs UPSTASH");
  });

  it("is 503 when Redis rejects the probe and omits the Redis error", async () => {
    const log = serverLog();
    liveRpc({ redisDown: true });
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual(notOk);
    expect(log()).toContain("could not read from the Quick Pay Redis store");
    expect(log()).not.toContain("redis-test-token");
  });

  it("is 503 within 5 s when Redis does not answer", async () => {
    const log = serverLog();
    liveRpc({ redisSilent: true });
    vi.useFakeTimers();
    let res: Response | undefined;
    const pending = GET().then((r) => {
      res = r;
    });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(res?.status).toBe(503);
    await pending;
    expect(await res!.json()).toEqual(notOk);
    expect(log()).toContain("could not read from the Quick Pay Redis store");
  });

  it.each([
    ["on another chain", { chainId: 11155420 }, "the RPC is on another chain"],
    ["showing no code at the address", { code: "0x" }, "no contract at TREASURY_ADDRESS"],
  ])("is 503 with the RPC %s", async (_, rpc, reason) => {
    const log = serverLog();
    const { methods } = liveRpc(rpc);
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual(notOk);
    expect(log()).toContain(reason);
    // The keys are only compared once the contract is known to be there.
    expect(methods).not.toContain("eth_call");
  });

  it.each([
    ["down", { down: true }, "HTTP request failed"],
    ["silent", { silent: true }, "the RPC did not answer in time"],
    ["silent on the key reads", { reads: "silent" }, "the RPC did not answer in time"],
    ["silent on the balance read", { balance: "silent" }, "the RPC did not answer in time"],
    // One 5 s limit for the whole check, not one per step.
    [
      "slow, then silent on the key reads",
      { reads: "silent", slowMs: 4_000 },
      "the RPC did not answer in time",
    ],
  ] as const)("is 503 within 5 s with the RPC %s", async (_, rpc, reason) => {
    const log = serverLog();
    const { operatorKey, signerKey } = liveRpc(rpc);
    vi.useFakeTimers();
    let res: Response | undefined;
    const pending = GET().then((r) => {
      res = r;
    });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(res?.status).toBe(503);
    await pending;
    expect(await res!.json()).toEqual(notOk);
    expect(log()).toContain(reason);
    expectNoKey(log(), operatorKey, signerKey);
  });

  it.each([
    [
      "the contract has another operator",
      { operator: OTHER_ADDRESS },
      `OPERATOR_KEY is not the key of the contract's operator ${OTHER_ADDRESS}`,
    ],
    [
      "the contract has another quote signer",
      { signer: OTHER_ADDRESS },
      `QUOTE_SIGNER_KEY is not the key of the contract's quoteSigner ${OTHER_ADDRESS}`,
    ],
    [
      "the key reads fail",
      { reads: "revert" },
      "could not read the contract's operator and quoteSigner",
    ],
    ["the operator has zero ETH", { balance: 0n }, "the operator has no ETH for gas"],
    ["the balance read fails", { balance: "revert" }, "could not read the operator's ETH balance"],
  ] as const)("is 503 when %s", async (_, rpc, reason) => {
    const log = serverLog();
    const { operatorKey, signerKey } = liveRpc(rpc);
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual(notOk);
    expect(log()).toContain(reason);
    expectNoKey(log(), operatorKey, signerKey);
  });

  it("logs what failed underneath when the key reads fail", async () => {
    const log = serverLog();
    liveRpc({ reads: "revert" });
    await GET();
    expect(log()).toMatch(/caused by:[\s\S]*execution reverted/);
  });

  it.each([
    ["missing", undefined],
    ["too short", "0x5ec7e75ec7e7"],
    // Above the curve order, so it has the right shape and is still refused.
    ["out of range", `0x${"f".repeat(64)}`],
  ])("is 503 with QUOTE_SIGNER_KEY %s", async (_, value) => {
    const log = serverLog();
    const { operatorKey, signerKey } = liveRpc();
    vi.stubEnv("QUOTE_SIGNER_KEY", value);
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual(notOk);
    expect(log()).toContain(
      `QUOTE_SIGNER_KEY is missing or invalid: the contract's quoteSigner is ${privateKeyToAccount(signerKey).address}`,
    );
    expectNoKey(log(), operatorKey, ...(value ? [value] : []));
  });

  it("is 503 with a null contract when nothing is set", async () => {
    vi.stubEnv("CHAIN_MODE", "live");
    vi.stubEnv("TREASURY_ADDRESS", undefined);
    vi.stubEnv("TREASURY_CHAIN_ID", undefined);
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, chain: 10, contract: null, mode: "live" });
  });

  it.each(["OPERATOR_KEY", "OPTIMISM_RPC_URL"])(
    "is 503 without %s, keeping the configured chain and address",
    async (name) => {
      const { fetch } = liveRpc();
      vi.stubEnv("TREASURY_CHAIN_ID", "11155420");
      vi.stubEnv(name, undefined);
      const res = await GET();
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ ...notOk, chain: 11155420 });
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("returns an error for an invalid CHAIN_MODE", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("CHAIN_MODE", "banana");
    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: { code: "CHAIN_ERROR", message: "internal error" },
    });
  });

  it("makes one check for 50 callers, and another 10 s later", async () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });
    const { methods, redis } = liveRpc();
    const callers = await Promise.all(Array.from({ length: 50 }, () => GET()));
    for (const res of callers) {
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, chain: 10, contract: TREASURY, mode: "live" });
    }
    const once = methods.length;
    expect(redis.commands).toHaveLength(1);

    vi.setSystemTime(1_009_999);
    expect((await GET()).status).toBe(200);
    expect(methods).toHaveLength(once);
    expect(redis.commands).toHaveLength(1);

    vi.setSystemTime(1_010_000);
    expect((await GET()).status).toBe(200);
    expect(methods).toHaveLength(2 * once);
    expect(redis.commands).toHaveLength(2);
  });

  it("shares a failure the same way", async () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });
    const log = serverLog();
    const { fetch } = liveRpc({ redisDown: true });
    const first = await GET();
    const calls = fetch.mock.calls.length;
    const logged = log();
    const second = await GET();
    expect([first.status, second.status]).toEqual([503, 503]);
    expect(await second.json()).toEqual(await first.json());
    expect(fetch).toHaveBeenCalledTimes(calls);
    expect(logged).toContain("could not read from the Quick Pay Redis store");
    expect(log()).toBe(logged);

    vi.setSystemTime(1_010_000);
    await GET();
    expect(fetch.mock.calls.length).toBeGreaterThan(calls);
  });

  it("keeps one mock client, so orders survive between requests", () => {
    vi.stubEnv("CHAIN_MODE", "mock");
    expect(getChain()).toBe(getChain());
  });
});
