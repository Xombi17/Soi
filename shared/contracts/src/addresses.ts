import addressesJson from "../addresses.json";
import type { Address, Hex } from "viem";

export interface ContractAddress {
  address: Address | null;
  deployBlock?: number | null;
  previous: Address[];
}

export interface KlerosAddresses {
  klerosCore: Address;
  disputeTemplateRegistry: Address;
  courtId: number;
  minJurors: number;
  templateId?: number | null;
}

export interface NetworkAddresses {
  chainId: number;
  usdc: Address;
  tusd?: Address;
  kleros?: KlerosAddresses;
  contracts: Record<string, ContractAddress>;
}

export type NetworkName = "optimism" | "optimismSepolia" | "arbitrumOne" | "arbitrumSepolia";

export const addresses = addressesJson as Record<NetworkName, NetworkAddresses>;

export function getNetwork(name: NetworkName): NetworkAddresses {
  const network = addresses[name];
  if (!network) {
    throw new Error(`Unknown network: ${name}`);
  }
  return network;
}

export function getNetworkByChainId(chainId: number): NetworkAddresses {
  const network = Object.values(addresses).find((entry) => entry.chainId === chainId);
  if (!network) {
    throw new Error(`Unknown chain id: ${chainId}`);
  }
  return network;
}

export function getContractAddress(
  name: NetworkName,
  contractName: string,
): Address {
  const entry = getNetwork(name).contracts[contractName];
  if (!entry?.address) {
    throw new Error(`No ${contractName} address for ${name}`);
  }
  return entry.address;
}

export type { Address, Hex };
