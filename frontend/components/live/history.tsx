"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/soi";
import { QUICKPAY } from "@/lib/flags";
import { paymentEntry, timeOfDay, type Entry } from "@/lib/live/history";
import { usePayments } from "@/lib/live/use-payments";
import { baht, usdc } from "@/lib/money";

/** Coarse on purpose: it only moves day headings, and a faster tick would redraw the whole list. */
function useHalfMinute() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** Payments saved on this device, newest first. */
export function useHistory(limit?: number) {
  const saved = usePayments();
  const payments = QUICKPAY === "live" ? saved : [];
  const now = useHalfMinute();
  const entries = [...payments].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit).map(paymentEntry);
  return { entries, payments, now };
}

export function Row({ entry: { title, status, at, satang, usdc: micro, href }, time }: { entry: Entry; time?: boolean }) {
  return (
    <li>
      <Link href={href}>
        <i aria-hidden><Icon name="qr" /></i>
        <p><b>{title}</b><span>{status}</span>{time && <span>{timeOfDay(at)}</span>}</p>
        <p>{satang === undefined ? <b>{usdc(micro)} USDC</b> : <><b>฿{baht(satang)}</b><span>{usdc(micro)} USDC</span></>}</p>
      </Link>
    </li>
  );
}
