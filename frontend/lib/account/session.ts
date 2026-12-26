/**
 * Who is logged in, without the Firebase code: the API client and the device's stores read this, and builds with no
 * accounts must not carry the SDK.
 */
import { useSyncExternalStore } from "react";

export const ACCOUNTS = !!process.env.NEXT_PUBLIC_FIREBASE_API_KEY;

export type User = { uid: string; email: string | null; verified: boolean; password: boolean };

/** The last account on this device. It outlives a login that ran out, so that a payment can still be finished. */
const OWNER_KEY = "soi.account";
/** Kept per account. Payments, bookings and transfers made before accounts existed go to the first one to log in. */
const CLAIMED = ["ethcm.payments.v1", "ethcm.bookings.v1", "ethcm.moves.v1"];
const PER_ACCOUNT = [...CLAIMED, "soi.traveller-check"];

/** `undefined` until Firebase has answered. */
let user: User | null | undefined;
let owner: string | null | undefined;
const listeners = new Set<() => void>();
const switched = new Set<() => void>();

export const subscribeUser = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const getUser = () => user;
export const useUser = () => useSyncExternalStore(subscribeUser, getUser, () => undefined);
/** Runs when a different account takes over this device. */
export const onSwitch = (f: () => void) => { switched.add(f); return () => { switched.delete(f); }; };

export function getOwner(): string | null {
  if (user) return user.uid;
  if (owner === undefined) {
    try { owner = localStorage.getItem(OWNER_KEY); } catch { owner = null; }
  }
  return owner;
}

export const keyFor = (key: string, uid = getOwner()) => (uid ? `${key}.${uid}` : key);

/** `localStorage`, holding each account's records apart. */
export function deviceStorage(): Pick<Storage, "getItem" | "setItem"> | undefined {
  if (typeof window === "undefined") return undefined;
  const store = window.localStorage;
  return { getItem: (key) => store.getItem(keyFor(key)), setItem: (key, value) => store.setItem(keyFor(key), value) };
}

export function publish(next: User | null) {
  if (next) {
    const before = getOwner();
    owner = next.uid;
    user = next;
    try {
      localStorage.setItem(OWNER_KEY, next.uid);
      if (!before) claim(next.uid);
    } catch {}
    if (before && before !== next.uid) switched.forEach((f) => f());
  } else user = null;
  listeners.forEach((f) => f());
}

function claim(uid: string) {
  for (const key of CLAIMED) {
    const held = localStorage.getItem(key);
    if (held === null) continue;
    localStorage.setItem(keyFor(key, uid), held);
    localStorage.removeItem(key);
  }
}

/** For a deleted account. */
export function forget(uid: string) {
  try {
    PER_ACCOUNT.forEach((key) => localStorage.removeItem(keyFor(key, uid)));
    localStorage.removeItem(OWNER_KEY);
  } catch {}
  owner = null;
}

/** Set once Firebase has started. */
export type Login = {
  /** `fresh` asks for a new token even if the old one has not run out. */
  token: (fresh: boolean) => Promise<string | null>;
  /** The API would not take the token. */
  refused: (code: "UNAUTHENTICATED" | "EMAIL_NOT_VERIFIED") => void;
};
let login: Login | undefined;
export const setLogin = (next: Login | undefined) => { login = next; };
export const getLogin = () => login;
