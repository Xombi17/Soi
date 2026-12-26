import type { Abi } from "viem";
import type { Hex } from "@ethcm/api";
import type { CHAIN_ID, ETH_SEPOLIA_CHAIN_ID } from "./chain.ts";

/** One transaction, as `useAction().run` takes it. */
export type Call = {
  chainId: typeof CHAIN_ID | typeof ETH_SEPOLIA_CHAIN_ID;
  address: Hex;
  abi: Abi;
  functionName: string;
  args: readonly unknown[];
  value?: bigint;
};
