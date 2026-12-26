import test from "node:test";
import assert from "node:assert/strict";
import { baht, MAX_SATANG, parseBaht, samplePrice, satangToUsdcMicro, usdc } from "./money.ts";
import { crc16, demoPayload, parseQr, testPayload } from "./qr.ts";

test("money converts without floating point", () => {
  assert.equal(parseBaht("150"), 15000n);
  assert.equal(parseBaht("1,020.5"), 102050n);
  for (const bad of ["", "0", "-5", "1.234", "abc"]) assert.equal(parseBaht(bad), null);
  assert.equal(baht(15000n, true), "150");
  assert.equal(baht(15032n), "150.32");
  assert.equal(usdc(satangToUsdcMicro(15000n)), "4.63");
  assert.ok(satangToUsdcMicro(MAX_SATANG) <= 5_000_000n);
});

test("the landing sample price has the live rate and fee in live mode", () => {
  assert.equal(samplePrice(6000n, true), 1_778_041n);
  assert.equal(usdc(samplePrice(6000n, true)), "1.78");
  assert.equal(usdc(samplePrice(12000n, true)), "3.56");
  assert.equal(usdc(samplePrice(6000n, false)), "1.86");
});

test("CRC matches the published CCITT-FALSE check value", () => assert.equal(crc16("123456789"), "29B1"));

test("test codes round-trip", () => {
  assert.deepEqual(parseQr(testPayload(15000n, "settle")), { kind: "test", satang: 15000n, scenario: "settle" });
  assert.equal(parseQr("PAYFI-TEST|15000|toString").kind, "unsupported");
  assert.equal(parseQr("PAYFI-TEST|-1|ok").kind, "unsupported");
});

test("only tag 29 in baht with a valid CRC counts as PromptPay", () => {
  const make = (tag: string, cur: string) => {
    const m = "0016A00000067701011101130000000000000";
    const s = `000201${tag}${m.length}${m}5303${cur}5406150.005802TH6304`;
    return s + crc16(s);
  };
  assert.deepEqual(parseQr(make("29", "764")), { kind: "promptpay", satang: 15000n });
  assert.equal(parseQr(make("30", "764")).kind, "unsupported");
  assert.equal(parseQr(make("29", "840")).kind, "unsupported");
  assert.equal(parseQr(make("29", "764").slice(0, -1) + "Z").kind, "unsupported");
  assert.equal(parseQr("https://example.com").kind, "unsupported");
});

test("the demo QR is the team's, with tag 54 when there is an amount", () => {
  assert.equal(demoPayload(null), "00020101021129370016A000000677010111011300660000000005802TH530376463048956");
  assert.ok(demoPayload(2005n).includes("540520.05"));
  assert.deepEqual(parseQr(demoPayload(2005n)), { kind: "promptpay", satang: 2005n });
  assert.deepEqual(parseQr(demoPayload(null)), { kind: "promptpay", satang: null });
});
