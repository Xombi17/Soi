import assert from "node:assert/strict";
import { test } from "node:test";
import { gate, type Visit } from "./gate.ts";
import { looksSent, problemFor, RESET_SENT } from "./problem.ts";
import { deviceStorage, forget, getOwner, onSwitch, publish } from "./session.ts";

const user = { uid: "a", email: "a@x.test", verified: true, password: true };
const visit = (over: Partial<Visit>): Visit => ({ path: "/wallet", order: false, next: null, accounts: true, user, outcome: "approved", synced: true, ...over });

test("public screens never ask for a login", () => {
  for (const path of ["/", "/live", "/demo", "/receipt", "/login", "/signup", "/reset", "/check-email", "/bookings/0xabc"]) {
    assert.equal(gate(visit({ path, user: null })), "open", path);
  }
  assert.equal(gate(visit({ path: "/pay", order: true, user: null })), "open");
});

test("signed out goes to the login, keeping only an entrance to return to", () => {
  assert.deepEqual(gate(visit({ path: "/scan", user: null })), { to: "/login?next=/scan" });
  assert.deepEqual(gate(visit({ path: "/pay", user: null })), { to: "/login?next=/wallet" });
  assert.deepEqual(gate(visit({ path: "/activity", user: null })), { to: "/login?next=/wallet" });
  assert.deepEqual(gate(visit({ path: "/bridge", user: null })), { to: "/login?next=/bridge" });
  // The removed Circle CCTP Move USDC route is no longer treated as a gated app screen.
  assert.equal(gate(visit({ path: "/move", user: null })), "open");
  assert.deepEqual(gate(visit({ path: "/verify", next: "/bookings", user: null })), { to: "/login?next=/bookings" });
  assert.deepEqual(gate(visit({ path: "/verify", next: "https://evil.test", user: null })), { to: "/login?next=/wallet" });
});

test("then the email, then the traveller check", () => {
  assert.deepEqual(gate(visit({ user: { ...user, verified: false } })), { to: "/check-email?next=/wallet" });
  assert.deepEqual(gate(visit({ outcome: null })), { to: "/verify?next=/wallet" });
  assert.deepEqual(gate(visit({ path: "/bridge", outcome: null })), { to: "/verify?next=/bridge" });
  assert.equal(gate(visit({ path: "/bridge", outcome: "approved" })), "open");
  assert.equal(gate(visit({ outcome: null, synced: false })), "wait");
  assert.equal(gate(visit({ path: "/verify", outcome: null })), "open");
  assert.equal(gate(visit({ user: undefined })), "wait");
  assert.equal(gate(visit({ path: "/activity", outcome: null })), "open");
  assert.equal(gate(visit({})), "open");
});

test("without accounts only the check is asked for, as before", () => {
  assert.equal(gate(visit({ accounts: false, user: undefined })), "open");
  assert.deepEqual(gate(visit({ accounts: false, user: undefined, outcome: null })), { to: "/verify?next=/wallet" });
});

test("problems never say whether an address is registered", () => {
  assert.equal(problemFor({ code: "auth/email-already-in-use" }, "signup"), problemFor({ code: "auth/internal-error" }, "signup"));
  assert.equal(problemFor({ code: "auth/user-not-found" }, "login"), problemFor({ code: "auth/wrong-password" }, "login"));
  assert.ok(looksSent({ code: "auth/user-not-found" }));
  assert.match(RESET_SENT, /^If that address/);
  assert.equal(problemFor({ code: "auth/popup-closed-by-user" }, "google"), "");
});

test("each account sees only its own records", () => {
  const held = new Map<string, string>([["ethcm.payments.v1", "old"], ["soi.traveller-check", "approved"]]);
  const storage = { getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => { held.set(k, v); }, removeItem: (k: string) => { held.delete(k); } };
  Object.assign(globalThis, { window: { localStorage: storage }, localStorage: storage });
  let switches = 0;
  onSwitch(() => switches++);

  publish({ ...user, uid: "first" });
  // What was there before accounts goes to the first to log in; the check does not.
  assert.equal(deviceStorage()!.getItem("ethcm.payments.v1"), "old");
  assert.equal(deviceStorage()!.getItem("soi.traveller-check"), null);
  publish(null);
  assert.equal(getOwner(), "first");
  publish({ ...user, uid: "second" });
  assert.equal(switches, 1);
  assert.equal(deviceStorage()!.getItem("ethcm.payments.v1"), null);
  forget("second");
  publish(null);
  assert.equal(getOwner(), null);
  assert.equal(held.get("ethcm.payments.v1.first"), "old");
});
