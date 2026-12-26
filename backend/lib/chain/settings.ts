// Settings and failures shared by the live chain clients. Setting errors name the setting and never
// the value: an RPC URL may hold a key.
import type { Hex } from "@ethcm/api";
import { getAddress, isAddress, zeroAddress } from "viem";

import { ApiException } from "@/lib/errors";

export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required in live mode`);
  return value;
}

export function contractAddress(name: string): Hex {
  const value = required(name);
  if (!isAddress(value) || value === zeroAddress) {
    throw new Error(`${name} is not a valid contract address`);
  }
  return getAddress(value);
}

export function rpcUrl(name: string): string {
  const url = required(name);
  if (!/^https?:\/\//.test(url) || !URL.canParse(url)) {
    throw new Error(`${name} is not an http(s) URL`);
  }
  return url;
}

export function chainError(message: string, cause?: unknown): ApiException {
  return Object.assign(new ApiException("CHAIN_ERROR", message), { cause });
}
