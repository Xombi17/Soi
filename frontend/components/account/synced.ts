import { useSyncExternalStore } from "react";

/** Whether the account's record has been read, or could not be: until then "not checked" is not yet known. */
let synced: string | null = null;
const listeners = new Set<() => void>();
export const setSynced = (uid: string) => { synced = uid; listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const useSynced = (uid: string | undefined) => useSyncExternalStore(subscribe, () => !!uid && synced === uid, () => false);
