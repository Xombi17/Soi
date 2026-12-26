import test from "node:test";
import assert from "node:assert/strict";
import { isRejected, mentions } from "./errors.ts";

test("only a refusal in the wallet counts as declined", () => {
  assert.ok(isRejected({ cause: { code: 4001 } }));
  assert.ok(isRejected({ name: "UserRejectedRequestError" }));
  assert.ok(isRejected(new Error("User rejected the request.")));
  for (const other of [new Error("timeout"), { code: -32000, message: "request rejected by node" }, null, "no"])
    assert.equal(isRejected(other), false);
});

test("a wrapped reason is found", () => {
  assert.ok(mentions({ message: "reverted", cause: { message: "transfer amount exceeds allowance" } }, /allowance/i));
  assert.equal(mentions(new Error("x"), /allowance/i), false);
});
