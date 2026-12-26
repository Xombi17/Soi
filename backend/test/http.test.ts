import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { ApiException } from "@/lib/errors";
import { address, bytes32, decimalString, readJson, route } from "@/lib/http";

const post = (body: string) => new Request("http://test/api", { method: "POST", body });
const schema = z.object({ id: bytes32 });
const id = `0x${"ab".repeat(32)}`;

describe("readJson", () => {
  it("returns the parsed body with ids lower-cased", async () => {
    const upper = `0x${"AB".repeat(32)}`;
    expect(await readJson(post(JSON.stringify({ id: upper })), schema, "BAD_QR")).toEqual({ id });
  });

  it.each([
    ["invalid JSON", "{"],
    ["an empty body", ""],
    ["a schema failure", JSON.stringify({ id: "0x12" })],
    ["a non-object", "null"],
    ["a body over 16 KB", JSON.stringify({ id, pad: "x".repeat(16 * 1024) })],
  ])("answers 400 with the given code for %s", async (_, body) => {
    await expect(readJson(post(body), schema, "TX_NOT_FOUND")).rejects.toMatchObject({
      code: "TX_NOT_FOUND",
      status: 400,
    });
  });

  it("does not echo the body in the message", async () => {
    const res = await readJson(post("secret-payload"), schema, "BAD_QR").catch((e: unknown) => e);
    expect((res as ApiException).message).not.toContain("secret");
  });
});

describe("shared pieces", () => {
  it("checksums an address and refuses a wrong checksum", () => {
    const good = "0x000000000000000000000000000000000000dEaD";
    expect(address.parse(good.toLowerCase())).toBe(good);
    expect(address.safeParse("0x000000000000000000000000000000000000DeAd").success).toBe(false);
    expect(address.safeParse("0x1234").success).toBe(false);
  });

  it.each(["1", "120.50"])("accepts the decimal %j", (value) => {
    expect(decimalString.safeParse(value).success).toBe(true);
  });

  it.each(["-1", "1e3", "1.", "", "1".repeat(41)])("rejects the decimal %j", (value) => {
    expect(decimalString.safeParse(value).success).toBe(false);
  });
});

describe("route", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("turns a thrown ApiException into its response, with any status override", async () => {
    const handler = route(async () => {
      throw new ApiException("TX_NOT_FOUND", "nope", 400);
    });
    const res = await handler(post(""), undefined);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: { code: "TX_NOT_FOUND", message: "nope" } });
  });

  it("hides unknown errors", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = route(async () => {
      throw new Error("http://rpc.example/key");
    });
    const res = await handler(post(""), undefined);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: { code: "CHAIN_ERROR", message: "internal error" } });
  });
});
