import test from "node:test";
import assert from "node:assert/strict";
import { createPaymentStore, type Payment } from "./payments.ts";

const id = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as const;
const payment = (n: number, over: Partial<Payment> = {}): Payment => ({
  orderId: id(n), payer: `0x${"a".repeat(40)}`, satang: 2000n, usdc: 592739n, rate: "33.87",
  maskedId: "****0000", expiry: 1_800_000_000n, createdAt: n, status: "quoted", ...over,
});
function memory(initial?: string) {
  let value: string | null = initial ?? null;
  return { getItem: () => value, setItem: (_: string, v: string) => { value = v; } };
}

test("payments survive a reload, with a stable snapshot and notices", () => {
  const storage = memory();
  const store = createPaymentStore(() => storage);
  let notices = 0;
  const stop = store.subscribe(() => notices++);
  assert.equal(store.save(payment(1)), true);
  assert.equal(store.list(), store.list());
  store.update(id(1), { txHash: id(9), status: "paid" });
  assert.equal(notices, 2);
  stop();
  const again = createPaymentStore(() => storage).get(id(1));
  assert.deepEqual(again, payment(1, { txHash: id(9), status: "paid" }));
  store.remove(id(1));
  assert.equal(notices, 2);
  assert.equal(store.list().length, 0);
});

test("unreadable or refusing storage never crashes", () => {
  for (const raw of ["{", "{}", "null", "7"]) assert.deepEqual(createPaymentStore(() => memory(raw)).list(), []);
  const broken = createPaymentStore(() => { throw new Error("denied"); });
  assert.deepEqual(broken.list(), []);
  assert.equal(broken.save(payment(1)), false);
  assert.equal(broken.list().length, 1);
});

test("payment history keeps only the masked scanned PromptPay identifier", () => {
  const storage = memory();
  const store = createPaymentStore(() => storage);
  store.save(payment(1, { scannedPromptPay: "Phone ****9599" }));
  store.update(id(1), { status: "paid" });
  assert.equal(createPaymentStore(() => storage).get(id(1))?.scannedPromptPay, "Phone ****9599");

  const fullIdentifier = "Phone 0981234567";
  store.save(payment(2, { scannedPromptPay: fullIdentifier }));
  assert.ok(!storage.getItem()?.includes(fullIdentifier));
  assert.equal(store.get(id(2))?.scannedPromptPay, undefined);
  const [entry] = JSON.parse(storage.getItem()!);
  storage.setItem("", JSON.stringify([{ ...entry, scannedPromptPay: fullIdentifier }]));
  assert.equal(store.get(id(2))?.scannedPromptPay, undefined);
});

test("bad entries are dropped", () => {
  const storage = memory();
  createPaymentStore(() => storage).save(payment(1));
  const [good] = JSON.parse(storage.getItem()!);
  storage.setItem("", JSON.stringify([
    null, good,
    { ...good, orderId: "0x12" }, { ...good, payer: "me" }, { ...good, satang: 2000 },
    { ...good, usdc: "1.5" }, { ...good, status: "lost" }, { ...good, txHash: "0xzz" },
  ]));
  assert.deepEqual(createPaymentStore(() => storage).list(), [payment(1)]);
});

test("at most 200 are kept, and no unfinished one is dropped", () => {
  const storage = memory();
  const kept = createPaymentStore(() => storage);
  kept.save(payment(0));
  for (let n = 1; n <= 230; n++) kept.save(payment(n, { status: "refunded" }));
  assert.equal(kept.list().length, 200);
  assert.ok(kept.get(id(0)) && kept.get(id(230)) && !kept.get(id(1)));
});
