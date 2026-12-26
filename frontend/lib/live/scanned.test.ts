import test from "node:test";
import assert from "node:assert/strict";
import { clearScanned, readScanned, saveScanned } from "./scanned.ts";

function install(refuse = false) {
  const map = new Map<string, string>();
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => { if (refuse) throw new Error("full"); map.set(k, v); },
      removeItem: (k: string) => { map.delete(k); },
    },
  });
  return map;
}

test("the scanned QR comes back with its amount, or without one", () => {
  install();
  assert.equal(readScanned(), undefined);
  saveScanned({ payload: "abc", satang: 2000n });
  assert.deepEqual(readScanned(), { payload: "abc", satang: 2000n });
  saveScanned({ payload: "abc", satang: null });
  assert.deepEqual(readScanned(), { payload: "abc", satang: null });
  clearScanned();
  assert.equal(readScanned(), undefined);
});

test("bad or refusing storage never crashes", () => {
  const map = install();
  for (const raw of ["{", "null", '{"payload":1}', '{"payload":"a","satang":"-1"}', '{"payload":"a","satang":"1.5"}']) {
    map.set("ethcm.scanned.v1", raw);
    assert.equal(readScanned(), undefined, raw);
  }
  install(true);
  saveScanned({ payload: "kept", satang: 1n });
  assert.deepEqual(readScanned(), { payload: "kept", satang: 1n });
  clearScanned();
  assert.equal(readScanned(), undefined);
});

test("the original QR survives reload separately from the demo shop and is cleared with the scan", () => {
  install();
  const switched = { payload: "demo shop", satang: 2000n, originalPayload: "original QR" };
  saveScanned(switched);
  assert.deepEqual(readScanned(), switched);
  clearScanned();
  assert.equal(readScanned(), undefined);
  saveScanned({ payload: "new scan", satang: null });
  assert.equal(readScanned()?.originalPayload, undefined);
});
