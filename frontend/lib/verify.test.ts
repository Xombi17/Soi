import assert from "node:assert/strict";
import { test } from "node:test";
import { ENTRANCES, isEntrance, nextAfter, outcomeFor, outcomeOf, readOutcome, sharpness, stayEnded, TRAVELLERS, type TravellerId } from "./verify.ts";

test("every demo choice ends in a known outcome", () => {
  for (const id of Object.keys(TRAVELLERS) as TravellerId[]) assert.ok(readOutcome(outcomeOf(id)));
  assert.equal(outcomeOf("nochip"), "approved");
});
test("a stay that has ended beats the demo choice, and today still counts", () => {
  assert.equal(outcomeFor("approved", "2026-12-26", "2026-12-27"), "expired");
  assert.equal(outcomeFor("approved", "2026-12-27", "2026-12-27"), "approved");
  assert.equal(outcomeFor("pending", "2027-01-01", "2026-12-27"), "pending");
});
test("a stay has ended only before today, a two-digit year included", () => {
  assert.equal(stayEnded("2026-12-26", "2026-12-27"), true);
  assert.equal(stayEnded("2026-12-27", "2026-12-27"), false);
  assert.equal(stayEnded("2026-12-28", "2026-12-27"), false);
  assert.equal(stayEnded("0027-06-30", "2026-12-27"), true);
});
test("the demo can still end a good stay as expired", () => {
  assert.equal(outcomeFor("expired", "2027-06-30", "2026-12-27"), "expired");
});
test("a flat picture has no sharpness and hard edges have a lot", () => {
  assert.equal(sharpness(new Array(100).fill(128), 10, 10), 0);
  assert.ok(sharpness(Array.from({ length: 100 }, (_, i) => ((i + Math.floor(i / 10)) % 2) * 255), 10, 10) > 1000);
});
test("only the app's entrances can be returned to", () => {
  for (const path of ENTRANCES) assert.equal(nextAfter(path), path);
  for (const bad of [null, "", "/", "/pay", "//evil.example", "https://evil.example", "javascript:alert(1)", "/wallet/../x", "/scan?x=1", "/Scan", "/bookings/new", "constructor", "__proto__"]) assert.equal(nextAfter(bad), "/wallet");
});
test("payments, receipts and booking links are never sent to the check", () => {
  for (const path of ["/", "/live", "/demo", "/verify", "/pay", "/receipt", "/bookings/new", "/bookings/0x1", "/bookings/0x1/dispute"]) assert.equal(isEntrance(path), false);
});
test("the bridge is an entrance that requires the simulated check", () => {
  assert.equal(isEntrance("/bridge"), true);
  assert.equal(nextAfter("/bridge"), "/bridge");
});
test("a changed stored value counts as not checked", () => {
  assert.equal(readOutcome("yes"), null);
  assert.equal(readOutcome(null), null);
});
