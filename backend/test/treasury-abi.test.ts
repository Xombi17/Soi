// The hand-typed ABI against the one built from the deployed contract's source.
import builtAbi from "@ethcm/contracts/abi/PromptPayTreasury.json";
import { expect, it } from "vitest";

import { TREASURY_ABI } from "@/lib/chain/treasury-abi";

type Param = { name?: string; type: string; indexed?: boolean; components?: readonly Param[] };
type Entry = {
  type: string;
  name?: string;
  stateMutability?: string;
  inputs?: readonly Param[];
  outputs?: readonly Param[];
};

// Drops the artifact's internalType and fills in what parseAbi leaves off: `indexed` when false,
// and the name of an unnamed return value.
const params = (list: readonly Param[] = []): object[] =>
  list.map(({ name = "", type, indexed = false, components }) => ({
    name,
    type,
    indexed,
    ...(components && { components: params(components) }),
  }));

const shape = ({ type, name, stateMutability, inputs, outputs }: Entry) => ({
  type,
  name,
  stateMutability,
  inputs: params(inputs),
  outputs: params(outputs),
});

it.each(TREASURY_ABI.map((entry) => [entry.name, entry] as const))(
  "%s matches the built contract",
  (name, entry) => {
    const built = (builtAbi as Entry[]).filter((e) => e.name === name);
    expect(built).toHaveLength(1);
    expect(shape(entry)).toEqual(shape(built[0]!));
  },
);
