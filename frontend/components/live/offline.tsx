"use client";
import { useSyncExternalStore } from "react";
import { Icon } from "@/components/soi";

const subscribe = (changed: () => void) => {
  addEventListener("online", changed);
  addEventListener("offline", changed);
  return () => { removeEventListener("online", changed); removeEventListener("offline", changed); };
};

export function Offline() {
  const offline = useSyncExternalStore(subscribe, () => !navigator.onLine, () => false);
  // The region stays, so that a screen reader hears the line arrive.
  return <div role="status">{offline && <p className="offline"><Icon name="alert" />You are offline. Prices and payments need a connection.</p>}</div>;
}
