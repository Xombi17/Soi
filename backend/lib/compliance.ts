import { isTravellerCheckApproved } from "@/lib/account";
import { requireAccount, requireApp } from "@/lib/auth";
import type { Identity } from "@/lib/auth/token";
import { ApiException } from "@/lib/errors";
import { getAccountStore } from "@/lib/store";

/**
 * Demo compliance gate for value-creating routes. Requires App Check (when configured), a signed-in
 * Firebase account with a verified email (when AUTH_REQUIRED=on), and an approved simulated
 * traveller check. With AUTH_REQUIRED=off it returns null, matching requireAccount.
 */
export async function requireApprovedCustomer(req: Request): Promise<Identity | null> {
  await requireApp(req);
  const account = await requireAccount(req);
  if (!account) return null;
  if (!(await isTravellerCheckApproved(getAccountStore(), account.uid))) {
    throw new ApiException("NOT_ALLOWED", "Complete the demo traveller check first", 403);
  }
  return account;
}
