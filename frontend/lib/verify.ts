import { useSyncExternalStore } from "react";
import { keyFor, subscribeUser } from "./account/session.ts";

/**
 * A rehearsal of the traveller check that a licensed partner would run. The person's photos and details stay in the
 * page's memory, the result is simulated, and only the outcome word is kept: on this device, and with the account.
 * This is not real KYC or AML: no identity, sanctions, PEP, or risk screening is performed.
 */
/** What the demo controls can make happen. */
export const TRAVELLERS = {
  approved: "The check passes (simulated)",
  nochip: "Passport chip cannot be read (simulated)",
  expired: "Permission to stay has ended (simulated)",
  mismatch: "Face does not match (simulated)",
  pending: "Partner still reviewing (simulated)",
} as const;
export type TravellerId = keyof typeof TRAVELLERS;
export type Outcome = "approved" | "pending" | "expired" | "mismatch";

/** What the check ends in. A passport without a chip takes the other way round, and still passes. */
export const outcomeOf = (id: TravellerId): Outcome => (id === "nochip" ? "approved" : id);

/** Both YYYY-MM-DD. A stay that ends today is still good. */
export const stayEnded = (until: string, today: string) => until < today;

/** The date the person gave counts before anything the demo controls chose. Both dates are YYYY-MM-DD. */
export const outcomeFor = (choice: TravellerId, until: string, today: string): Outcome => (stayEnded(until, today) ? "expired" : outcomeOf(choice));

/** A photo smaller than this on its short side is too small to read a page from. */
export const MIN_SIDE = 600;
/** How much neighbouring pixels differ: the variance of a Laplacian over a grey picture. Blur brings it towards 0. */
export function sharpness(grey: ArrayLike<number>, width: number, height: number) {
  let sum = 0, squares = 0, n = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const v = 4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - width] - grey[i + width];
      sum += v;
      squares += v * v;
      n++;
    }
  }
  return n ? squares / n - (sum / n) ** 2 : 0;
}

export const VERIFY_HREF = "/verify";
/**
 * Where the app is entered. A first visit to one of these is sent to the check, and only they can be returned to.
 * Payments, receipts and booking links are left out: they must always be reachable.
 */
export const ENTRANCES = ["/wallet", "/scan", "/test-qr", "/top-up", "/bookings", "/bridge"] as const;
export type Entrance = (typeof ENTRANCES)[number];
export const isEntrance = (path: string | null): path is Entrance => (ENTRANCES as readonly (string | null)[]).includes(path);
export const nextAfter = (next: string | null): Entrance => (isEntrance(next) ? next : "/wallet");

const KEY = "soi.traveller-check";
const OUTCOMES: readonly string[] = ["approved", "pending", "expired", "mismatch"];
export const readOutcome = (raw: string | null): Outcome | null => (raw && OUTCOMES.includes(raw) ? (raw as Outcome) : null);

// Remembered per account, so the next person on the phone does not inherit it.
let held: { key: string; outcome: Outcome | null } | undefined;
const listeners = new Set<() => void>();
export const getOutcome = () => {
  const key = keyFor(KEY);
  if (held?.key !== key) {
    try { held = { key, outcome: readOutcome(localStorage.getItem(key)) }; } catch { held = { key, outcome: null }; }
  }
  return held.outcome;
};
const subscribe = (f: () => void) => {
  listeners.add(f);
  const stop = subscribeUser(f);
  return () => { listeners.delete(f); stop(); };
};

export function saveOutcome(outcome: Outcome | null) {
  const key = keyFor(KEY);
  held = { key, outcome };
  // Private windows may refuse storage; the check then lasts until the page is closed.
  try { if (outcome) localStorage.setItem(key, outcome); else localStorage.removeItem(key); } catch {}
  listeners.forEach((f) => f());
}

/** `undefined` while the page is still being served, so nobody sees "not checked" for a moment. */
export const useOutcome = () => useSyncExternalStore<Outcome | null | undefined>(subscribe, getOutcome, () => undefined);
