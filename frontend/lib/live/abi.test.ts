import test from "node:test";
import assert from "node:assert/strict";
import deployed from "@ethcm/contracts/abi/PromptPayTreasury.json" with { type: "json" };
import { TREASURY_ABI } from "./abi.ts";

type Item = Record<string, unknown>;

// `internalType` is compiler detail, and parseAbi leaves out empty names and `indexed: false`.
const plain = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value, (key, v) => (key === "internalType" || (key === "name" && v === "") || (key === "indexed" && v === false) || (key === "anonymous" && v === false) ? undefined : v)));

test("the treasury ABI matches the deployed one", () => {
  for (const item of TREASURY_ABI as readonly Item[]) {
    const found = (deployed as Item[]).find((d) => d.type === item.type && d.name === item.name);
    assert.ok(found, `${item.name} is not in the contract`);
    assert.deepEqual(plain(item), plain(found), String(item.name));
  }
});
