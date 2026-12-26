import { ApiException } from "@/lib/errors";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/**
 * Testnet demo block list. This is NOT a real sanctions list or screening service: it is a static,
 * comma-separated list of addresses in BLOCKED_ADDRESSES used to demonstrate a refusal path.
 */
export function blockedAddressList(raw = process.env.BLOCKED_ADDRESSES): Set<string> {
  const blocked = new Set<string>();
  for (const entry of (raw ?? "").split(",")) {
    const value = entry.trim();
    if (ADDRESS.test(value)) blocked.add(value.toLowerCase());
  }
  return blocked;
}

export function isBlockedAddress(address: string, raw = process.env.BLOCKED_ADDRESSES): boolean {
  return ADDRESS.test(address) && blockedAddressList(raw).has(address.toLowerCase());
}

export function assertAddressAllowed(address: string, raw = process.env.BLOCKED_ADDRESSES): void {
  if (isBlockedAddress(address, raw)) {
    throw new ApiException("NOT_ALLOWED", "This address is on the demo block list", 403);
  }
}
