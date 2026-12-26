import { afterEach, describe, expect, it, vi } from "vitest";

import { chainMode } from "@/lib/env";

describe("chainMode", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    [undefined, "mock"],
    ["", "mock"],
    ["mock", "mock"],
    ["live", "live"],
  ])("reads CHAIN_MODE=%j as %s", (value, expected) => {
    vi.stubEnv("CHAIN_MODE", value);
    expect(chainMode()).toBe(expected);
  });

  it.each(["LIVE", "off", " mock"])("throws on %j", (value) => {
    vi.stubEnv("CHAIN_MODE", value);
    expect(() => chainMode()).toThrow(/CHAIN_MODE/);
  });
});
