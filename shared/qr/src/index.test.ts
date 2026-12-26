import test from "node:test";
import assert from "node:assert/strict";
import { crc16, parsePromptPay } from "@ethcm/qr";

const PHONE_WITH_AMOUNT =
  "00020101021229370016A000000677010111011300668999999995802TH53037645406420.006304CF9E";

test("CRC matches the published CCITT-FALSE check value", () => {
  assert.equal(crc16("123456789"), "29B1");
});

test("a published phone payload parses", () => {
  assert.deepEqual(parsePromptPay(PHONE_WITH_AMOUNT), {
    ok: true,
    target: { type: "phone", value: "0066899999999" },
    maskedId: "****9999",
    amountSatang: 42000n,
    dynamic: true,
  });
});

test("a wrong checksum is BAD_QR", () => {
  assert.deepEqual(parsePromptPay(PHONE_WITH_AMOUNT.slice(0, -1) + "0"), { ok: false, code: "BAD_QR", reason: "crc" });
});
