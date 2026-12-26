import { ACCOUNT_ERROR_CODES, ERROR_CODES, type ErrorCode } from "@ethcm/api";
import { HttpRequestError } from "viem";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiException, errorResponse } from "@/lib/errors";

const expected: Record<ErrorCode, number> = {
  BAD_QR: 400,
  NOT_ALLOWED: 403,
  QUOTE_EXPIRED: 410,
  OVER_CAP: 400,
  TX_NOT_FOUND: 404,
  BUSY: 409,
  CHAIN_ERROR: 502,
};

describe("errorResponse", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(ERROR_CODES)("maps %s to its status and body", async (code) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = errorResponse(new ApiException(code, "why"));
    expect(res.status).toBe(expected[code]);
    expect(await res.json()).toEqual({ error: { code, message: "why" } });
  });

  it("keeps the account codes apart from the frozen list, with their own statuses", () => {
    expect(ACCOUNT_ERROR_CODES.filter((code) => (ERROR_CODES as readonly string[]).includes(code))).toEqual([]);
    expect(ACCOUNT_ERROR_CODES.map((code) => new ApiException(code, "why").status)).toEqual([401, 403, 400, 403]);
  });

  it("names the Bearer scheme on a 401 only", () => {
    expect(errorResponse(new ApiException("UNAUTHENTICATED", "why")).headers.get("www-authenticate")).toBe("Bearer");
    expect(errorResponse(new ApiException("EMAIL_NOT_VERIFIED", "why")).headers.get("www-authenticate")).toBeNull();
  });

  it("logs a Redis error without the command, which holds stored values", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    errorResponse(new Error('WRONGPASS bad token, command was: ["set","k","private evidence"]'));
    const logged = String(log.mock.calls[0]?.[0]);
    expect(logged).toContain("WRONGPASS");
    expect(logged).not.toContain("private evidence");
  });

  it("hides the message of an unknown error and logs it without the URL", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = errorResponse(new Error("request to https://rpc.example/v2/SECRET failed"));
    const text = await res.text();

    expect(res.status).toBe(500);
    expect(JSON.parse(text)).toEqual({ error: { code: "CHAIN_ERROR", message: "internal error" } });
    expect(text).not.toContain("SECRET");
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]).toEqual([expect.stringContaining("request to [url] failed")]);
    expect(log.mock.calls[0]![0]).not.toContain("SECRET");
  });
});

describe("the log of an unknown error", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function logged(error: unknown): string {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    errorResponse(error);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]).toHaveLength(1);
    return log.mock.calls[0]![0] as string;
  }

  it.each([
    "http://rpc.example/v2/SECRET",
    "HTTPS://rpc.example/v2?key=SECRET",
    "ws://rpc.example/SECRET",
    "wss://rpc.example/SECRET",
    "rediss://default:SECRET@db.example:6379",
    "https://user:SECRET@rpc.example/a(b),c'd",
  ])("replaces %s in the message of the error and of a nested cause", (url) => {
    const inner = new Error(`connect to ${url} refused`);
    inner.stack = `Error: at ${url}\n    at fetch (${url})`;
    const outer = new Error(`request failed, URL: ${url}`, {
      cause: new Error("middle", { cause: inner }),
    });

    const text = logged(outer);

    expect(text).not.toContain("SECRET");
    expect(text).toContain("request failed, URL: [url]");
    expect(text).toContain("connect to [url] refused");
    // Stack traces are not logged at all.
    expect(text).not.toContain("at fetch");
  });

  it("drops request bodies, calldata, tokens, JWTs and long hex values from logged errors", () => {
    const body = '{"method":"eth_sendRawTransaction","params":["0xdeadbeef"]}';
    const tokenJwt = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyIn0.c2lnbmF0dXJl";
    const longHex = "ab".repeat(40);
    const error = new Error(
      `The contract function "transfer" reverted.\n\nRequest body: ${body}\nRaw Call Arguments:\n  authorization: Bearer topsecret\n  jwt: ${tokenJwt}\n  payload: ${longHex}\nContract Call:\n  data: private-evidence-text`,
    );
    const text = logged(error);
    expect(text).toContain("The contract function \"transfer\" reverted.");
    for (const hidden of [body, "topsecret", tokenJwt, longHex, "private-evidence-text", "Raw Call Arguments", "Request body"]) {
      expect(text).not.toContain(hidden);
    }
    vi.restoreAllMocks();
    expect(logged(new Error("auth Basic dXNlcjpwYXNz failed"))).not.toContain("dXNlcjpwYXNz");
  });

  it("logs a viem error by its short message, with no key left", () => {
    const error = new HttpRequestError({
      url: "https://rpc.example/v2/SECRET",
      body: { method: "eth_call" },
      cause: new Error("fetch https://rpc.example/v2/SECRET failed"),
    });

    const text = logged(error);

    expect(text).toContain("HttpRequestError: HTTP request failed.");
    expect(text).toContain("[url]");
    expect(text).not.toContain("SECRET");
  });

  const rpcFailure = () =>
    new Error("HTTP request failed. URL: https://opt-mainnet.example/v2/SECRETKEY");

  it.each<[string, (cause: Error) => ApiException]>([
    [
      "passed to the constructor",
      (cause) => new ApiException("CHAIN_ERROR", "rpc failed", undefined, { cause }),
    ],
    [
      "assigned afterwards",
      (cause) => Object.assign(new ApiException("CHAIN_ERROR", "rpc failed"), { cause }),
    ],
  ])("logs the cause of a CHAIN_ERROR %s, without the key", async (_, wrap) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = errorResponse(wrap(rpcFailure()));

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: { code: "CHAIN_ERROR", message: "rpc failed" } });
    expect(log).toHaveBeenCalledTimes(1);
    const text = log.mock.calls[0]![0] as string;
    expect(text).toContain("ApiException: rpc failed");
    expect(text).toContain("caused by:\nError: HTTP request failed. URL: [url]");
    expect(text).not.toContain("SECRETKEY");
  });

  it.each(ERROR_CODES.filter((code) => code !== "CHAIN_ERROR"))("does not log a %s", (code) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    errorResponse(new ApiException(code, "why", undefined, { cause: rpcFailure() }));
    expect(log).not.toHaveBeenCalled();
  });

  it("keeps a given status alongside a cause", () => {
    const error = new ApiException("TX_NOT_FOUND", "why", 400, { cause: "because" });
    expect(error).toMatchObject({ status: 400, cause: "because" });
  });

  it("never logs other fields of an error", () => {
    const error = Object.assign(new Error("boom"), {
      url: "https://rpc.example/SECRET",
      headers: { authorization: "Bearer SECRET" },
    });
    expect(logged(error)).not.toContain("SECRET");
  });

  it("follows five causes and no further", () => {
    let error = new Error("level 6");
    for (let level = 5; level >= 0; level--) {
      error = new Error(`level ${level}`, { cause: error });
    }
    const text = logged(error);
    expect(text).toContain("level 5");
    expect(text).not.toContain("level 6");
  });

  it("ends on an error that is its own cause", () => {
    const loop = new Error("loop");
    loop.cause = loop;
    expect(logged(loop)).toContain("loop");
  });

  it.each([
    ["a string", "see https://rpc.example/SECRET", "see [url]"],
    ["a plain object", { url: "https://rpc.example/SECRET" }, "undefined: undefined"],
    ["nothing", undefined, ""],
  ])("copes with %s being thrown", (_, thrown, expected) => {
    expect(logged(thrown)).toBe(expected);
  });
});
