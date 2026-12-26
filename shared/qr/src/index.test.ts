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

// These are published library vectors from the test suites of dtinth/promptpay-qr and
// kittinan/php-promptpay-qr, not photographed shop codes.
const VECTORS = [
  ["00020101021129370016A000000677010111011300668999999995802TH53037646304FE29", "phone", "0066899999999", null, false],
  [PHONE_WITH_AMOUNT, "phone", "0066899999999", 42000n, true],
  ["00020101021129370016A000000677010111021312345678901235802TH53037646304EC40", "nationalId", "1234567890123", null, false],
  ["00020101021129390016A00000067701011103150123456789012345802TH530376463049781", "ewallet", "012345678901234", null, false],
  ["00020101021229390016A00000067701011103150040000065797185802TH53037645406200.5063048A37", "ewallet", "004000006579718", 20050n, true],
  ["00020101021229370016A000000677010111011300668912345675802TH5303764541113371337.756304B7D7", "phone", "0066891234567", 1337133775n, true],
] as const;

const accepted = (payload: string) => {
  const r = parsePromptPay(payload);
  assert.ok(r.ok, r.ok ? "" : r.reason);
  return r;
};

for (const [payload, type, value, amountSatang, dynamic] of VECTORS) {
  test(`published vector: ${type} ${value} ${amountSatang ?? "no amount"}`, () => {
    assert.deepEqual(parsePromptPay(payload), {
      ok: true,
      target: { type, value },
      maskedId: `****${value.slice(-4)}`,
      amountSatang,
      dynamic,
    });
  });
}

const f = (tag: string, value: string) => tag + String(value.length).padStart(2, "0") + value;
const seal = (body: string) => `${body}6304${crc16(`${body}6304`)}`;

const AID = f("00", "A000000677010111");
const PHONE = f("01", "0066899999999");
const HEAD = f("00", "01") + f("01", "11");
const TAG29 = f("29", AID + PHONE);
const TH = f("58", "TH");
const BAHT = f("53", "764");

const build = ({ merchant = TAG29, country = TH, currency = BAHT, extra = "" } = {}) =>
  seal(HEAD + merchant + country + currency + extra);

const sized = (length: number) => {
  let extra = "";
  for (let tag = 80; build({ extra }).length < length; tag++) {
    const room = length - build({ extra }).length - 4;
    extra += f(String(tag), "x".repeat(Math.min(room, 90)));
  }
  const payload = build({ extra });
  assert.equal(payload.length, length);
  return payload;
};

const VALID = VECTORS[0][0];

const REJECTED: [string, unknown, string][] = [
  ["wrong checksum", VALID.slice(0, -4) + "0000", "crc"],
  ["tag 30 in place of 29", build({ merchant: f("30", AID + PHONE) }), "not-promptpay"],
  ["tags 29 and 30 together", build({ merchant: TAG29 + f("30", AID + PHONE) }), "not-promptpay"],
  ["no tag 29", build({ merchant: "" }), "not-promptpay"],
  ["wrong AID", build({ merchant: f("29", f("00", "A000000677010112") + PHONE) }), "not-promptpay"],
  ["two id sub-tags", build({ merchant: f("29", AID + PHONE + f("02", "1234567890123")) }), "not-promptpay"],
  ["an unknown sub-tag beside the id", build({ merchant: f("29", AID + PHONE + f("04", "1234567890")) }), "not-promptpay"],
  ["id of the wrong length", build({ merchant: f("29", AID + f("01", "0899999999")) }), "not-promptpay"],
  ["id that is not digits", build({ merchant: f("29", AID + f("01", "00668999999a9")) }), "not-promptpay"],
  ["country other than TH", build({ country: f("58", "SG") }), "not-promptpay"],
  ["currency 840", build({ currency: f("53", "840") }), "currency"],
  ["no currency", build({ currency: "" }), "currency"],
  ["amount 0.00", build({ extra: f("54", "0.00") }), "amount"],
  ["amount 1.234", build({ extra: f("54", "1.234") }), "amount"],
  ["amount abc", build({ extra: f("54", "abc") }), "amount"],
  ["amount over 13 characters", build({ extra: f("54", "12345678901.00") }), "amount"],
  ["truncated payload", VALID.slice(0, -3), "format"],
  ["duplicate top-level tag", build({ currency: BAHT + BAHT }), "format"],
  ["duplicate sub-tag", build({ merchant: f("29", AID + PHONE + PHONE) }), "format"],
  ["stray bytes after the CRC", `${VALID}00`, "format"],
  ["an object after the CRC", VALID + f("62", "ab"), "format"],
  ["a URL", "https://example.com", "format"],
  ["empty string", "", "format"],
  ["513 characters", sized(513), "format"],
  ["undefined", undefined, "format"],
  ["a number", 42, "format"],
];

for (const [name, input, reason] of REJECTED) {
  test(`rejects ${name} as ${reason}`, () => {
    assert.deepEqual(parsePromptPay(input as string), { ok: false, code: "BAD_QR", reason });
  });
}

test("the synthetic baseline is accepted, so each rejection is caused by its one change", () => {
  accepted(build());
});

test("accepts 512 characters", () => {
  accepted(sized(512));
});

test("accepts surrounding whitespace", () => {
  assert.equal(accepted(`  ${PHONE_WITH_AMOUNT}\n`).amountSatang, 42000n);
});

test("accepts a lower-case checksum", () => {
  accepted(PHONE_WITH_AMOUNT.slice(0, -4) + PHONE_WITH_AMOUNT.slice(-4).toLowerCase());
});

test("accepts tags ordered 53, 54, 58", () => {
  assert.equal(accepted(seal(HEAD + TAG29 + BAHT + f("54", "1.5") + TH)).amountSatang, 150n);
});
