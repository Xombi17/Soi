/** The account as our API keeps it. The same shape as `Account` in the accounts plan. */
import { request } from "../live/api.ts";
import type { Outcome } from "../verify.ts";

export type Account = {
  uid: string; email: string | null; emailVerified: boolean; name: string | null;
  travellerCheck: { outcome: Outcome; checkedAt: number; simulated: true } | null;
  createdAt: number;
};

const TIMEOUT_MS = 8_000;

export const readAccount = () => request<Account>("/api/me", undefined, TIMEOUT_MS);
/** Only the outcome word ever leaves the phone, and the server treats it as a claim, not proof. */
export const saveCheck = (outcome: Outcome) => request<Account>("/api/me/traveller-check", { outcome }, TIMEOUT_MS, undefined, "json", "PUT");
export const deleteAccount = () => request<void>("/api/me", undefined, TIMEOUT_MS, undefined, "json", "DELETE");
