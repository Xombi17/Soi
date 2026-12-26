import test from "node:test";
import assert from "node:assert/strict";
import { thaiPhone } from "./qr-details.ts";

test("only format a PromptPay phone with the Thai country prefix", () => {
  const value = "0066000000000";
  assert.equal(thaiPhone({ type: "phone", value }), "000-000-0000");
  assert.equal(thaiPhone({ type: "nationalId", value }), undefined);
  assert.equal(thaiPhone({ type: "phone", value: "0000000000000" }), undefined);
});
