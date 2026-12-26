"use client";
import { useEffect, useRef } from "react";
import { start } from "@/lib/account/firebase";
import { readAccount, saveCheck } from "@/lib/account/record";
import { useUser } from "@/lib/account/session";
import { getOutcome, saveOutcome, useOutcome } from "@/lib/verify";
import { setSynced } from "./synced";

const HAS_API = !!process.env.NEXT_PUBLIC_API_URL;

/** Starts the login and keeps the traveller check's outcome with the account. */
export function AccountRoot() {
  const user = useUser();
  const uid = user?.verified ? user.uid : undefined;
  const outcome = useOutcome();
  /** What the server last had. `undefined` until it has answered. */
  const sent = useRef<{ uid: string; outcome: string | null }>(undefined);

  useEffect(start, []);

  useEffect(() => {
    if (!uid) return;
    let over = false;
    (async () => {
      try {
        if (!HAS_API) return;
        const account = await readAccount();
        if (over) return;
        const theirs = account.travellerCheck?.outcome ?? null;
        sent.current = { uid, outcome: theirs };
        const here = getOutcome();
        if (!here && theirs) saveOutcome(theirs);
        else if (here && !theirs) await saveCheck(here);
      } catch {
        // The app works without the record; the check is then asked for on this device.
      } finally {
        if (!over) setSynced(uid);
      }
    })();
    return () => { over = true; };
  }, [uid]);

  // A check finished later is passed on too.
  useEffect(() => {
    const last = sent.current;
    if (!outcome || !uid || last?.uid !== uid || last.outcome === outcome) return;
    last.outcome = outcome;
    saveCheck(outcome).catch(() => {});
  }, [outcome, uid]);

  return null;
}
