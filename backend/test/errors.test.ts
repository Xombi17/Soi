import { ERROR_CODES, type ErrorCode } from "@ethcm/api";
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
    const res = errorResponse(new ApiException(code, "why"));
    expect(res.status).toBe(expected[code]);
    expect(await res.json()).toEqual({ error: { code, message: "why" } });
  });

  it("hides the message of an unknown error and logs the original", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const original = new Error("request to https://rpc.example/v2/SECRET failed");

    const res = errorResponse(original);
    const text = await res.text();

    expect(res.status).toBe(500);
    expect(JSON.parse(text)).toEqual({ error: { code: "CHAIN_ERROR", message: "internal error" } });
    expect(text).not.toContain("SECRET");
    expect(log).toHaveBeenCalledWith(original);
  });
});
