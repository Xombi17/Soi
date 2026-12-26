"use client";
import { useSyncExternalStore } from "react";
import { Icon, type IconName } from "@/components/soi";
import "@/styles/app-motion.css";

type Toast = { id: number; message: string; icon: IconName; open: boolean };
// A module store, so a message outlives the screen that sent it.
let current: Toast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const set = (next: Toast) => { current = next; listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** A short confirmation. Errors stay inline, next to what caused them. A new message replaces the last. */
export function toast(message: string, icon: IconName = "check") {
  clearTimeout(timer);
  set({ id: (current?.id ?? 0) + 1, message, icon, open: true });
  timer = setTimeout(() => { if (current) set({ ...current, open: false }); }, 3000);
}

export function Toasts() {
  const t = useSyncExternalStore(subscribe, () => current, () => null);
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {t && <p key={t.id} className="toast" data-open={t.open}><Icon name={t.icon} />{t.message}</p>}
    </div>
  );
}
