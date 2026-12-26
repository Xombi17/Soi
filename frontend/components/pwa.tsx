"use client";
import { useEffect, useSyncExternalStore } from "react";
import { PWA } from "@/lib/flags";
import { installHelp, type InstallHelp } from "@/lib/install";

const SCRIPT = "/sw.js";
// The names sw.js uses.
const CACHE_PREFIX = "soi-offline-";

type InstallEvent = Event & { prompt(): Promise<unknown> };
let offered: InstallEvent | null = null;
const listeners = new Set<() => void>();
const offer = (next: InstallEvent | null) => { offered = next; listeners.forEach((f) => f()); };

// Outside any component: the browser offers this once, often before the screen that shows the button is opened.
if (PWA && typeof window !== "undefined") {
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); offer(e as InstallEvent); });
  addEventListener("appinstalled", () => offer(null));
}

const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const help = () => installHelp({
  userAgent: navigator.userAgent,
  platform: navigator.platform,
  touchPoints: navigator.maxTouchPoints,
  standalone: matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true,
  prompt: !!offered,
});

export const useInstallHelp = () => useSyncExternalStore<InstallHelp>(subscribe, help, () => null);

/** The browser allows its dialog to be asked for only once. */
export function promptInstall() {
  const event = offered;
  offer(null);
  void event?.prompt().catch(() => {});
}

/** Switching the flag off has to remove the worker a browser already holds. */
async function remove() {
  const script = new URL(SCRIPT, location.origin).href;
  for (const r of await navigator.serviceWorker.getRegistrations()) {
    if ((r.active ?? r.waiting ?? r.installing)?.scriptURL === script) await r.unregister();
  }
  for (const name of await caches.keys()) if (name.startsWith(CACHE_PREFIX)) await caches.delete(name);
}

export function Pwa() {
  useEffect(() => {
    // Missing on plain HTTP and in some in-app browsers.
    if (!("serviceWorker" in navigator)) return;
    if (!PWA) { void remove().catch(() => {}); return; }
    const register = () => void navigator.serviceWorker.register(SCRIPT, { updateViaCache: "none" }).catch(() => {});
    if (document.readyState === "complete") { register(); return; }
    addEventListener("load", register, { once: true });
    return () => removeEventListener("load", register);
  }, []);
  return null;
}
