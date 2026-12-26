import test from "node:test";
import assert from "node:assert/strict";
import { clearScanned, readScanned, saveScanned } from "./scanned.ts";

function install() {
  const map = new Map<string, string>();
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => { map.set(k, v); },
      removeItem: (k: string) => { map.delete(k); },
    },
  });
  return map;
}

test("the scanned QR stays in memory with its amount, or without one", () => {
  install();
  clearScanned();
  assert.equal(readScanned(), undefined);
  saveScanned({ payload: "abc", satang: 2000n });
  assert.deepEqual(readScanned(), { payload: "abc", satang: 2000n });
  saveScanned({ payload: "abc", satang: null });
  assert.deepEqual(readScanned(), { payload: "abc", satang: null });
  clearScanned();
  assert.equal(readScanned(), undefined);
});

test("the original QR stays separate from the demo shop until cleared", () => {
  install();
  const switched = { payload: "demo shop", satang: 2000n, originalPayload: "original QR" };
  saveScanned(switched);
  assert.deepEqual(readScanned(), switched);
  clearScanned();
  assert.equal(readScanned(), undefined);
  saveScanned({ payload: "new scan", satang: null });
  assert.equal(readScanned()?.originalPayload, undefined);
});

test("raw QR payloads are never written to sessionStorage", () => {
  const map = install();
  saveScanned({ payload: "00020101021129370016A000000677010111011300660000000005802TH", satang: 2000n, originalPayload: "original" });
  assert.deepEqual(readScanned(), {
    payload: "00020101021129370016A000000677010111011300660000000005802TH",
    satang: 2000n,
    originalPayload: "original",
  });
  assert.equal(map.size, 0);
  clearScanned();
});
