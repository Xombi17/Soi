import type { Account, TravellerOutcome } from "@ethcm/api";

import type { Identity } from "@/lib/auth/token";
import { decryptText, encryptText } from "@/lib/crypto";
import { UNSAFE_TEXT } from "@/lib/http";
import type { Store } from "@/lib/store";
import { unlinkAllWallets } from "@/lib/wallet-link";

/** `name` is the legacy plaintext shape; new writes use `nameEnc`. */
type Profile = { createdAt: number; nameEnc?: string | null; name?: string | null };
/** `outcome` is the legacy plaintext shape; new writes use `outcomeEnc`. */
type Check = { checkedAt: number; outcomeEnc?: string; outcome?: TravellerOutcome };
type Deps = { store: Store; now: () => number };

const profileKey = (uid: string) => `account:${uid}`;
const checkKey = (uid: string) => `check:${uid}`;
const nameContext = (uid: string) => `account:${uid}:name`;
const outcomeContext = (uid: string) => `check:${uid}:outcome`;

function storedName(uid: string, profile: Profile): string | null {
  if (profile.nameEnc) return decryptText(profile.nameEnc, nameContext(uid));
  return profile.name ?? null;
}

function storedOutcome(uid: string, check: Check): TravellerOutcome | undefined {
  if (check.outcomeEnc) return decryptText(check.outcomeEnc, outcomeContext(uid)) as TravellerOutcome;
  return check.outcome;
}

/** The name trimmed, or null when it may not be shown. */
export function cleanName(value: string): string | null {
  const name = value.trim();
  return name.length >= 1 && name.length <= 80 && !UNSAFE_TEXT.test(name) ? name : null;
}

async function profile({ store, now }: Deps, uid: string): Promise<Profile> {
  const key = profileKey(uid);
  const found = await store.get<Profile>(key);
  if (found) return found;
  const fresh: Profile = { createdAt: now(), nameEnc: null };
  await store.set(key, fresh, { nx: true });
  // Read back: another first call may have written its own, and a retried NX can answer false.
  return (await store.get<Profile>(key)) ?? fresh;
}

export async function readAccount(deps: Deps, who: Identity): Promise<Account> {
  const account = await profile(deps, who.uid);
  const name = storedName(who.uid, account);
  const check = await deps.store.get<Check>(checkKey(who.uid));
  const outcome = check ? storedOutcome(who.uid, check) : undefined;
  return {
    uid: who.uid,
    email: who.email,
    emailVerified: who.emailVerified,
    name: name ?? (who.name === null ? null : cleanName(who.name)),
    travellerCheck: check && outcome ? { outcome, checkedAt: check.checkedAt, simulated: true } : null,
    createdAt: account.createdAt,
  };
}

export async function renameAccount(deps: Deps, who: Identity, name: string): Promise<Account> {
  const { createdAt } = await profile(deps, who.uid);
  const nameEnc = name ? encryptText(name, nameContext(who.uid)) : null;
  await deps.store.set(profileKey(who.uid), { createdAt, nameEnc } satisfies Profile);
  return readAccount(deps, who);
}

export async function recordTravellerCheck(
  deps: Deps,
  who: Identity,
  outcome: TravellerOutcome,
): Promise<Account> {
  await profile(deps, who.uid);
  await deps.store.set(checkKey(who.uid), {
    checkedAt: deps.now(),
    outcomeEnc: encryptText(outcome, outcomeContext(who.uid)),
  } satisfies Check);
  return readAccount(deps, who);
}

/** Demo gate only: the stored check is simulated and is not real KYC. */
export async function isTravellerCheckApproved(store: Store, uid: string): Promise<boolean> {
  const check = await store.get<Check>(checkKey(uid));
  if (!check) return false;
  return storedOutcome(uid, check) === "approved";
}

export async function deleteAccount({ store }: Deps, uid: string): Promise<void> {
  await unlinkAllWallets(store, uid);
  await store.del(checkKey(uid));
  await store.del(profileKey(uid));
}
