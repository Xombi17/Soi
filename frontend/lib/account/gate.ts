import { isEntrance, nextAfter, VERIFY_HREF, type Outcome } from "../verify.ts";
import type { User } from "./session.ts";

export type Visit = {
  path: string;
  /** `/pay?order=…`: a payment that has started, which must stay reachable to finish or refund. */
  order: boolean;
  /** The `next` already in the address. */
  next: string | null;
  accounts: boolean;
  user: User | null | undefined;
  /** `null`: not checked. */
  outcome: Outcome | null | undefined;
  /** The account's record has been read, so "not checked" can be believed. */
  synced: boolean;
};

/** `wait` covers the screen until there is enough to decide. */
export type Verdict = { to: string } | "wait" | "open";

const needsLogin = ({ path, order }: Visit) =>
  isEntrance(path) || path === VERIFY_HREF || path === "/activity" || path === "/move" || path === "/bridge" || (path === "/pay" && !order)
  || (path.startsWith("/bookings/") && !/^\/bookings\/0x/.test(path));

export function gate(visit: Visit): Verdict {
  const { path, next, accounts, user, outcome, synced } = visit;
  const check = { to: `${VERIFY_HREF}?next=${path}` };
  if (!accounts) return outcome === null && isEntrance(path) ? check : "open";
  if (!needsLogin(visit)) return "open";
  if (user === undefined) return "wait";
  const back = nextAfter(path === VERIFY_HREF ? next : path);
  if (!user) return { to: `/login?next=${back}` };
  if (!user.verified) return { to: `/check-email?next=${back}` };
  if (outcome !== null || !isEntrance(path)) return "open";
  return synced ? check : "wait";
}
