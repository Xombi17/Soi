import type { Account, TravellerOutcome } from "@ethcm/api";

import type { Identity } from "@/lib/auth/token";
import { UNSAFE_TEXT } from "@/lib/http";
import type { Store } from "@/lib/store";

type Profile = { createdAt: number; name: string | null };
type Check = { outcome: TravellerOutcome; checkedAt: number };
type Deps = { store: Store; now: () => number };

const profileKey = (uid: string) => `account:${uid}`;
const checkKey = (uid: string) => `check:${uid}`;

/** The name trimmed, or null when it may not be shown. */
export function cleanName(value: string): string | null {
  const name = value.trim();
  return name.length >= 1 && name.length <= 80 && !UNSAFE_TEXT.test(name) ? name : null;
}

async function profile({ store, now }: Deps, uid: string): Promise<Profile> {
  const key = profileKey(uid);
  const found = await store.get<Profile>(key);
  if (found) return found;
  const fresh: Profile = { createdAt: now(), name: null };
  await store.set(key, fresh, { nx: true });
  // Read back: another first call may have written its own, and a retried NX can answer false.
  return (await store.get<Profile>(key)) ?? fresh;
}

export async function readAccount(deps: Deps, who: Identity): Promise<Account> {
  const { createdAt, name } = await profile(deps, who.uid);
  const check = await deps.store.get<Check>(checkKey(who.uid));
  return {
    uid: who.uid,
    email: who.email,
    emailVerified: who.emailVerified,
    name: name ?? (who.name === null ? null : cleanName(who.name)),
    travellerCheck: check && { ...check, simulated: true },
    createdAt,
  };
}

export async function renameAccount(deps: Deps, who: Identity, name: string): Promise<Account> {
  const { createdAt } = await profile(deps, who.uid);
  await deps.store.set(profileKey(who.uid), { createdAt, name } satisfies Profile);
  return readAccount(deps, who);
}

export async function recordTravellerCheck(
  deps: Deps,
  who: Identity,
  outcome: TravellerOutcome,
): Promise<Account> {
  await profile(deps, who.uid);
  await deps.store.set(checkKey(who.uid), { outcome, checkedAt: deps.now() } satisfies Check);
  return readAccount(deps, who);
}

/** Demo gate only: the stored check is simulated and is not real KYC. */
export async function isTravellerCheckApproved(store: Store, uid: string): Promise<boolean> {
  const check = await store.get<Check>(checkKey(uid));
  return check?.outcome === "approved";
}

export async function deleteAccount({ store }: Deps, uid: string): Promise<void> {
  await store.del(checkKey(uid));
  await store.del(profileKey(uid));
}
