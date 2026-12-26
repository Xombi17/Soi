// Links wallet addresses to a Firebase account. A personal_sign message proves control; no
// transaction is sent and the server never sees a private key.
import { randomBytes } from "node:crypto";

import type { Hex, LinkedWallet, WalletChallengeResponse } from "@ethcm/api";
import { getAddress, verifyMessage } from "viem";

import { ApiException } from "@/lib/errors";
import type { Store } from "@/lib/store";

const CHALLENGE_TTL_SECONDS = 10 * 60;
const MAX_WALLETS = 10;
const NONCE = /^[0-9a-f]{32}$/;
const SIGNATURE = /^0x[0-9a-fA-F]{130}$/;
const LOCK_SECONDS = 15;

const challengeKey = (nonce: string) => `wallet:link:nonce:${nonce}`;
const ownerKey = (address: string) => `wallet:owner:${address.toLowerCase()}`;
const listKey = (uid: string) => `account:wallets:${uid}`;
const lockKey = (uid: string) => `wallet:link:lock:${uid}`;

type Challenge = { uid: string; address: Hex; message: string; expiresAt: number };
type WalletListEntry = { address: Hex; linkedAt: number };

export type WalletLinkDeps = { store: Store; now: () => number };

function cleanAddress(value: string): Hex {
  try {
    if (!/^0x[0-9a-fA-F]{40}$/.test(value)) throw new Error();
    return getAddress(value);
  } catch {
    throw new ApiException("INVALID_ACCOUNT", "wallet address is not valid", 400);
  }
}

/** Newest first, duplicates removed (a retried LPUSH after a lost reply is harmless). */
export async function listLinkedWallets(store: Store, uid: string): Promise<LinkedWallet[]> {
  const listed = await store.lrange<WalletListEntry>(listKey(uid), 0, MAX_WALLETS * 2 - 1);
  const seen = new Set<string>();
  const wallets: LinkedWallet[] = [];
  for (const entry of listed) {
    if (!entry || typeof entry.address !== "string" || typeof entry.linkedAt !== "number") continue;
    let address: Hex;
    try {
      address = getAddress(entry.address);
    } catch {
      continue;
    }
    const key = address.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    wallets.push({ address, linkedAt: entry.linkedAt });
  }
  return wallets.slice(0, MAX_WALLETS);
}

export async function walletChallenge(
  { store, now }: WalletLinkDeps,
  uid: string,
  rawAddress: string,
  base: string,
): Promise<WalletChallengeResponse> {
  const address = cleanAddress(rawAddress);
  const nonce = randomBytes(16).toString("hex");
  const expiresAt = now() + CHALLENGE_TTL_SECONDS;
  const message = [
    base,
    "",
    "Link this wallet to your PayFi demo account.",
    "",
    `Account: ${uid}`,
    `Wallet: ${address}`,
    `Nonce: ${nonce}`,
    `Expires: ${new Date(expiresAt * 1000).toISOString()}`,
    "",
    "Signing proves you control this wallet. It sends no transaction and costs no gas.",
  ].join("\n");
  await store.set(challengeKey(nonce), { uid, address, message, expiresAt } satisfies Challenge, {
    nx: true,
    ex: CHALLENGE_TTL_SECONDS,
  });
  return { nonce, message, expiresAt };
}

async function withListLock<T>({ store, now }: WalletLinkDeps, uid: string, run: () => Promise<T>): Promise<T> {
  const key = lockKey(uid);
  const token = randomBytes(16).toString("hex");
  const held = await store.set(key, token, { nx: true, ex: LOCK_SECONDS });
  if (!held && (await store.get<string>(key)) !== token) {
    throw new ApiException("BUSY", "wallet linking is busy, try again", 429);
  }
  try {
    return await run();
  } finally {
    await store.releaseLock(key, token).catch(() => {});
  }
}

async function addToList(store: Store, uid: string, wallet: WalletListEntry): Promise<boolean> {
  const existing = await listLinkedWallets(store, uid);
  if (existing.some((w) => w.address.toLowerCase() === wallet.address.toLowerCase())) return true;
  if (existing.length >= MAX_WALLETS) return false;
  await store.lpush(listKey(uid), wallet);
  await store.ltrim(listKey(uid), 0, MAX_WALLETS * 2 - 1);
  return true;
}

export async function linkWallet(
  deps: WalletLinkDeps,
  uid: string,
  { nonce, signature }: { nonce: string; signature: string },
): Promise<LinkedWallet[]> {
  if (!NONCE.test(nonce)) throw new ApiException("INVALID_ACCOUNT", "invalid wallet challenge", 400);
  if (!SIGNATURE.test(signature)) throw new ApiException("INVALID_ACCOUNT", "invalid wallet signature", 400);
  const challenge = await deps.store.get<Challenge>(challengeKey(nonce));
  if (!challenge) throw new ApiException("NOT_ALLOWED", "this wallet challenge has expired; request a new one", 400);
  if (challenge.uid !== uid) throw new ApiException("NOT_ALLOWED", "this wallet challenge belongs to another account", 403);
  if (deps.now() >= challenge.expiresAt) {
    await deps.store.del(challengeKey(nonce)).catch(() => {});
    throw new ApiException("NOT_ALLOWED", "this wallet challenge has expired; request a new one", 400);
  }

  const valid = await verifyMessage({
    address: challenge.address,
    message: challenge.message,
    signature: signature as Hex,
  }).catch(() => false);
  if (!valid) throw new ApiException("NOT_ALLOWED", "the wallet signature does not match", 403);

  return withListLock(deps, uid, async () => {
    const owner = await deps.store.get<{ uid: string }>(ownerKey(challenge.address));
    if (owner && owner.uid !== uid) {
      throw new ApiException("NOT_ALLOWED", "this wallet is already linked to another account", 409);
    }
    const now = deps.now();
    const wallet: WalletListEntry = { address: challenge.address, linkedAt: now };
    if (owner) {
      // Same account again after a lost reply: make sure the list has it, then consume the nonce.
      const ok = await addToList(deps.store, uid, wallet);
      if (!ok) throw new ApiException("NOT_ALLOWED", `you can link at most ${MAX_WALLETS} wallets`, 400);
      await deps.store.del(challengeKey(nonce)).catch(() => {});
      return listLinkedWallets(deps.store, uid);
    }
    const existing = await listLinkedWallets(deps.store, uid);
    if (existing.length >= MAX_WALLETS) {
      throw new ApiException("NOT_ALLOWED", `you can link at most ${MAX_WALLETS} wallets`, 400);
    }
    const claimed = await deps.store.set(ownerKey(challenge.address), { uid, address: challenge.address, linkedAt: now }, { nx: true });
    if (!claimed) {
      const winner = await deps.store.get<{ uid: string }>(ownerKey(challenge.address));
      if (winner && winner.uid !== uid) {
        throw new ApiException("NOT_ALLOWED", "this wallet is already linked to another account", 409);
      }
    }
    const added = await addToList(deps.store, uid, wallet);
    if (!added) throw new ApiException("NOT_ALLOWED", `you can link at most ${MAX_WALLETS} wallets`, 400);
    // The listing is the proof the write landed; a lost reply on LPUSH must not report success early.
    const listed = await listLinkedWallets(deps.store, uid);
    if (!listed.some((w) => w.address.toLowerCase() === challenge.address.toLowerCase())) {
      throw new Error("wallet link was not stored");
    }
    await deps.store.del(challengeKey(nonce)).catch(() => {});
    return listed;
  });
}

export async function unlinkWallet({ store }: WalletLinkDeps, uid: string, rawAddress: string): Promise<LinkedWallet[]> {
  const address = cleanAddress(rawAddress);
  const owner = await store.get<{ uid: string }>(ownerKey(address));
  if (owner?.uid === uid) await store.del(ownerKey(address));
  const remaining = (await listLinkedWallets(store, uid)).filter(
    (w) => w.address.toLowerCase() !== address.toLowerCase(),
  );
  const key = listKey(uid);
  await store.del(key);
  for (const wallet of [...remaining].reverse()) await store.lpush(key, wallet);
  return remaining;
}

export async function unlinkAllWallets(store: Store, uid: string): Promise<void> {
  const wallets = await listLinkedWallets(store, uid);
  for (const wallet of wallets) {
    const owner = await store.get<{ uid: string }>(ownerKey(wallet.address));
    if (owner?.uid === uid) await store.del(ownerKey(wallet.address));
  }
  await store.del(listKey(uid));
}
