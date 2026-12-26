import { getAddress, toHex } from "viem";
import { generatePrivateKey } from "viem/accounts";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/health/route";
import { getChain } from "@/lib/chain";

const TREASURY = getAddress(`0x${"7a".repeat(20)}`);

type Rpc = { chainId?: number; code?: string; down?: boolean; silent?: boolean };

/** Live settings, with `fetch` answering as the RPC. */
function liveRpc({ chainId = 10, code = "0x6001", down, silent }: Rpc = {}) {
  vi.stubEnv("CHAIN_MODE", "live");
  vi.stubEnv("TREASURY_ADDRESS", TREASURY);
  vi.stubEnv("TREASURY_CHAIN_ID", undefined);
  vi.stubEnv("OPTIMISM_RPC_URL", "http://rpc.invalid");
  vi.stubEnv("OPERATOR_KEY", generatePrivateKey());
  vi.stubEnv("QUOTE_SIGNER_KEY", undefined);
  const fetch = vi.fn(async (_url: unknown, init: RequestInit) => {
    if (down) throw new TypeError("fetch failed");
    if (silent) return new Promise<Response>(() => {});
    const { id, method, params } = JSON.parse(init.body as string);
    if (method === "eth_getCode") expect(getAddress(params[0])).toBe(TREASURY);
    const result = method === "eth_chainId" ? toHex(chainId) : code;
    return Response.json({ jsonrpc: "2.0", id, result });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const notOk = { ok: false, chain: 10, contract: TREASURY, mode: "live" };

describe("GET /api/health", () => {
  afterEach(() => {
    delete (globalThis as { ethcmLiveChain?: unknown }).ethcmLiveChain;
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

  it("is ok when the RPC is on the chain and the contract has code", async () => {
    const fetch = liveRpc();
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, chain: 10, contract: TREASURY, mode: "live" });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["on another chain", { chainId: 11155420 }],
    ["showing no code at the address", { code: "0x" }],
  ])("is 503 with the RPC %s", async (_, rpc) => {
    liveRpc(rpc);
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual(notOk);
  });

  it.each([
    ["down", { down: true }],
    ["silent", { silent: true }],
  ])("is 503 within 5 s with the RPC %s", async (_, rpc) => {
    liveRpc(rpc);
    vi.useFakeTimers();
    let res: Response | undefined;
    const pending = GET().then((r) => {
      res = r;
    });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(res?.status).toBe(503);
    await pending;
    expect(await res!.json()).toEqual(notOk);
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
      const fetch = liveRpc();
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

  it("keeps one mock client, so orders survive between requests", () => {
    vi.stubEnv("CHAIN_MODE", "mock");
    expect(getChain()).toBe(getChain());
  });
});
