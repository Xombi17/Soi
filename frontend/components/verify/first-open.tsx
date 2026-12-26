"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { useSynced } from "@/components/account/synced";
import { gate } from "@/lib/account/gate";
import { ACCOUNTS, useUser } from "@/lib/account/session";
import { useOutcome } from "@/lib/verify";
import "./first-open.css";

/** Sends a visit to whatever comes first: the login, the email, the traveller check. Covers the screen it came in by. */
function Gate() {
  const path = usePathname();
  const router = useRouter();
  const search = useSearchParams();
  const user = useUser();
  const verdict = gate({
    path, order: search.has("order"), next: search.get("next"), accounts: ACCOUNTS,
    user, outcome: useOutcome(), synced: useSynced(user?.uid),
  });
  const to = typeof verdict === "object" ? verdict.to : undefined;
  useEffect(() => { if (to) router.replace(to); }, [to, router]);
  return verdict === "open" ? null : <div className="vf-cover" aria-hidden />;
}

export const FirstOpen = () => <Suspense fallback={null}><Gate /></Suspense>;
