"use client";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { calm, Count } from "@/components/motion";
import { Bar, Dot, Screen } from "@/components/soi";
import { ITEMS, offer, shares, type Booking, type ItemId } from "@/lib/bookings";
import { usdc } from "@/lib/money";
import { useStore } from "@/lib/store";
import { payLabel, type TokenId } from "@/lib/tokens";

type Api = {
  bookings: Booking[];
  hold(itemId: ItemId, serviceTime: number, tokenId?: TokenId): string;
  act(id: string, change: (b: Booking, now: number) => Booking): void;
};
const Ctx = createContext<Api | null>(null);
export const useBookings = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("BookingsProvider is missing");
  return c;
};

export function BookingsProvider({ children }: { children: ReactNode }) {
  const { spend, deposit, log } = useStore();
  const [bookings, setBookings] = useState<Booking[]>([]);
  // Money moves must happen once, so changes are computed from a ref and not inside a state updater.
  const latest = useRef(bookings);
  const save = useCallback((next: Booking[]) => { latest.current = next; setBookings(next); }, []);

  const hold = useCallback((itemId: ItemId, serviceTime: number, tokenId: TokenId = "USDC") => {
    const item = ITEMS[itemId];
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const b = offer({ id, itemId, amount: item.amount, serviceTime }, Date.now());
    spend(b.amount, tokenId);
    log({ icon: item.icon, title: item.name, note: "Booking held, simulated", micro: -b.amount, paid: tokenId === "USDC" ? undefined : payLabel(b.amount, tokenId) });
    save([b, ...latest.current]);
    return id;
  }, [spend, log, save]);

  const act = useCallback<Api["act"]>((id, change) => {
    const before = latest.current.find((b) => b.id === id);
    if (!before) return;
    let after: Booking;
    // A deadline can pass between drawing a button and pressing it. The redraw then removes the button.
    try { after = change(before, Date.now()); } catch { return save([...latest.current]); }
    const back = before.status !== after.status ? shares(after)?.payer : undefined;
    if (back) {
      deposit(back, false);
      log({ icon: "rate", title: ITEMS[after.itemId].name, note: after.ruling === 3 ? "Your half after the ruling, simulated" : "Booking refund, simulated", micro: back });
    }
    save(latest.current.map((b) => (b.id === id ? after : b)));
  }, [deposit, log, save]);

  const value = useMemo(() => ({ bookings, hold, act }), [bookings, hold, act]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** A share of the money, counted up from nothing when it first shows. */
export function Rising({ micro }: { micro: bigint }) {
  const [value, setValue] = useState(() => (typeof window === "undefined" || calm() ? Number(micro) : 0));
  useEffect(() => setValue(Number(micro)), [micro]);
  return <Count value={value} show={(n) => `${usdc(BigInt(Math.round(n)))} USDC`} />;
}

/** Stands in for the wallet app. Escape counts as declining. */
export function WalletSheet({ open, title, confirm, decline = "Decline", onConfirm, onDecline, children }: {
  open: boolean; title: string; confirm: string; decline?: string; onConfirm(): void; onDecline(): void; children: ReactNode;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (open) sheet.current?.showModal(); else sheet.current?.close(); }, [open]);
  return (
    <dialog ref={sheet} className="sheet" onCancel={(e) => { e.preventDefault(); onDecline(); }} aria-labelledby="ask">
      <h2 id="ask">{title}</h2>
      {children}
      <button className="btn go" onClick={onConfirm}>{confirm}</button>
      <button className="btn line" onClick={onDecline}>{decline}</button>
    </dialog>
  );
}

export const Missing = ({ title, children, href, link }: { title: string; children: ReactNode; href: string; link: string }) => (
  <Screen>
    <Bar title="Bookings" back="/bookings" here="bookings" />
    <main className="bk-missing">
      <h1>{title}<Dot /></h1>
      <p>{children}</p>
      <Link className="btn go" href={href} transitionTypes={["back"]}>{link}</Link>
    </main>
  </Screen>
);

export const NotFound = () => (
  <Missing title="Booking not found" href="/bookings" link="See bookings">This demo keeps bookings only until you refresh or close the page.</Missing>
);
