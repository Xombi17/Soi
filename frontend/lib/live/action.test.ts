import test from "node:test";
import assert from "node:assert/strict";
import { oneAtATime, runSteps, type Steps } from "./action.ts";

const id = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as const;

test("an action's outcome says what may have happened", async () => {
  let time = 0;
  const revert = (reason: string) => Object.assign(new Error(reason), { cause: { name: "ContractFunctionRevertedError", reason } });
  const steps = (over: Partial<Steps> = {}): Steps => ({
    simulate: async () => {}, write: async () => id(1), wait: async (hash) => ({ status: "success", hash }),
    sleep: async (ms) => { time += ms; }, now: () => time, ...over,
  });
  const fail = (error: unknown) => async (): Promise<never> => { throw error; };
  assert.deepEqual(await runSteps(steps()), { kind: "done", hash: id(1) });
  assert.deepEqual(await runSteps(steps({ simulate: fail(revert("not offered")) })), { kind: "refused", reason: "not offered" });
  assert.deepEqual(await runSteps(steps({ write: fail({ code: 4001 }) })), { kind: "declined" });
  assert.deepEqual(await runSteps(steps({ write: fail(new Error("lost")) })), { kind: "unknown", hash: undefined });
  assert.deepEqual(await runSteps(steps({ wait: fail(new Error("timeout")) })), { kind: "unknown", hash: id(1) });
  let calls = 0;
  const reverted = await runSteps(steps({ simulate: async () => { if (calls++) throw revert("accept expired"); }, wait: async (hash) => ({ status: "reverted", hash }) }));
  assert.deepEqual(reverted, { kind: "refused", reason: "accept expired", hash: id(1) });
  let lag = 2;
  const late = await runSteps(steps({ allowanceWaitMs: 10_000, simulate: async () => { if (lag--) throw revert("ERC20: transfer amount exceeds allowance"); } }));
  assert.equal(late?.kind, "done");
  assert.equal((await runSteps(steps({ allowanceWaitMs: 4_000, simulate: fail(revert("exceeds allowance")) })))?.kind, "refused");
  assert.equal(await runSteps(steps({ wanted: () => false, write: fail(new Error("asked")) })), undefined);
});

test("a second call while one runs is ignored", async () => {
  const gate = oneAtATime();
  let runs = 0;
  const work = async () => ++runs;
  assert.deepEqual(await Promise.all([gate(work), gate(work)]), [1, undefined]);
  assert.equal(await gate(work), 2);
});
