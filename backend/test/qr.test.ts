import { describe, expect, it } from "vitest";

import { ApiException } from "@/lib/errors";
import { parseQr } from "@/lib/qr";

const field = (tag: string, value: string) => tag + String(value.length).padStart(2, "0") + value;

// A second CRC-16/CCITT-FALSE, so the parser is not checked against its own code.
function withCrc(body: string): string {
  const data = `${body}6304`;
  let crc = 0xffff;
  for (const byte of Buffer.from(data)) {
    let x = ((crc >> 8) ^ byte) & 0xff;
    x ^= x >> 4;
    crc = ((crc << 8) ^ (x << 12) ^ (x << 5) ^ x) & 0xffff;
  }
  return data + crc.toString(16).toUpperCase().padStart(4, "0");
}

type Parts = { aid?: string; currency?: string; amount?: string; accountTag?: string };

function payload({
  aid = "A000000677010111",
  currency = "764",
  amount,
  accountTag = "29",
}: Parts = {}): string {
  return withCrc(
    field("00", "01") +
      field("01", amount === undefined ? "11" : "12") +
      field(accountTag, field("00", aid) + field("01", "0066800000000")) +
      field("58", "TH") +
      field("53", currency) +
      (amount === undefined ? "" : field("54", amount)),
  );
}

function expectBadQr(input: string) {
  expect(() => parseQr(input)).toThrow(ApiException);
  expect(() => parseQr(input)).toThrow(expect.objectContaining({ code: "BAD_QR" }));
}

describe("parseQr", () => {
  it("reads a static QR", () => {
    expect(parseQr(payload())).toEqual({ proxyId: "0066800000000", satang: null });
  });

  // Payloads published by the promptpay-qr library.
  it("accepts payloads produced by another generator", () => {
    expect(
      parseQr("00020101021129370016A000000677010111011300668012345675802TH530376463046197"),
    ).toEqual({ proxyId: "0066801234567", satang: null });
    expect(
      parseQr(
        "00020101021229370016A000000677010111011300660000000005802TH530376454044.226304E469",
      ),
    ).toEqual({ proxyId: "0066000000000", satang: 422n });
  });

  it.each([
    ["0.29", 29n],
    ["0.07", 7n],
    ["1.1", 110n],
    ["120", 12000n],
    ["120.50", 12050n],
    ["90071992547409.93", 9007199254740993n],
  ])("turns amount %s into %s satang", (amount, satang) => {
    expect(parseQr(payload({ amount })).satang).toBe(satang);
  });

  it.each(["1.234", "-1", "1,50", "abc", ""])("rejects amount %j", (amount) => {
    expectBadQr(payload({ amount }));
  });

  it("rejects a wrong CRC", () => {
    const good = payload();
    const last = good.endsWith("0") ? "1" : "0";
    expectBadQr(good.slice(0, -1) + last);
  });

  it("rejects a payload changed after the CRC was made", () => {
    expectBadQr(payload({ amount: "10.00" }).replace("10.00", "90.00"));
  });

  it("rejects a currency other than THB", () => {
    expectBadQr(payload({ currency: "840" }));
  });

  it("rejects a QR without tag 29", () => {
    expectBadQr(payload({ accountTag: "30" }));
  });

  it("rejects another application id", () => {
    expectBadQr(payload({ aid: "A000000677010112" }));
  });

  it("rejects a field longer than the payload", () => {
    expectBadQr(withCrc("000201" + "2999"));
  });

  it.each(["", "hello", "000201"])("rejects %j", (input) => {
    expectBadQr(input);
  });
});
