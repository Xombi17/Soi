import { describe, expect, it } from "vitest";

import { formatDecimal, parseDecimal } from "@/lib/money";

describe("parseDecimal", () => {
  it.each([
    ["120.50", 2, 12050n],
    ["120", 2, 12000n],
    ["0.07", 2, 7n],
    ["5", 6, 5_000_000n],
    ["90071992547409.93", 2, 9007199254740993n],
  ])("reads %s with %i decimals", (value, decimals, expected) => {
    expect(parseDecimal(value, decimals)).toBe(expected);
  });

  it.each(["-1", "+1", "1e3", "1.234", "1,50", "1.", ".5", "", " 1", "0x10"])(
    "rejects %j",
    (value) => {
      expect(parseDecimal(value, 2)).toBeNull();
    },
  );
});

describe("formatDecimal", () => {
  it.each([
    [12050n, 2, "120.50"],
    [7n, 2, "0.07"],
    [2_970_415n, 6, "2.970415"],
    [0n, 6, "0.000000"],
    [42n, 0, "42"],
  ])("writes %s with %i decimals", (value, decimals, expected) => {
    expect(formatDecimal(value, decimals)).toBe(expected);
  });
});
