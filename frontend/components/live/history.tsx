"use client";
import { useQueries } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useConnection, usePublicClient } from "wagmi";
import { Icon } from "@/components/soi";
import { BOOKING, QUICKPAY } from "@/lib/flags";
import { BOOKING_CHAIN_ID, readBooking } from "@/lib/live/booking/chain";
import { toBookingId } from "@/lib/live/booking/check";
import { useStoredBookings } from "@/lib/live/booking/use-bookings";
import { bookingEntry, paymentEntry, timeOfDay, type Entry } from "@/lib/live/history";
import { usePayments } from "@/lib/live/use-payments";
import { baht, usdc } from "@/lib/money";

/** Coarse on purpose: it only moves day headings and deadlines, and a faster tick would redraw the whole list. */
function useHalfMinute() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** Payments and bookings saved on this device, newest first. Only the bookings within `limit` are read from the chain. */
export function useHistory(limit?: number) {
  const payments = usePayments();
  const stored = useStoredBookings();
  const { address } = useConnection();
  const client = usePublicClient({ chainId: BOOKING_CHAIN_ID });
  const now = useHalfMinute();
  const newest = [
    ...(QUICKPAY === "live" ? payments.map((payment) => ({ at: payment.createdAt, payment, booking: undefined })) : []),
    ...(BOOKING === "live" ? stored.map((booking) => ({ at: booking.createdAt, payment: undefined, booking })) : []),
  ].sort((a, b) => b.at - a.at).slice(0, limit);
  const bookings = newest.flatMap((x) => x.booking ?? []);
  const reads = useQueries({
    queries: bookings.map((b) => ({
      // The booking screens' key, so both see one answer.
      queryKey: ["booking", toBookingId(b.id)],
      queryFn: () => readBooking(client!, toBookingId(b.id)!),
      enabled: !!client,
      retry: 1,
      // Offline has to show as a failed read, not as a pause.
      networkMode: "always" as const,
    })),
  });
  const entries = newest.map((x) => {
    if (x.payment) return paymentEntry(x.payment);
    const read = reads[bookings.indexOf(x.booking)];
    return bookingEntry(x.booking, read.data, address, now, read.isError);
  });
  return { entries, payments: QUICKPAY === "live" ? payments : [], now };
}

export function Row({ entry: { kind, title, status, at, satang, usdc: micro, href }, time }: { entry: Entry; time?: boolean }) {
  return (
    <li>
      <Link href={href}>
        <i aria-hidden><Icon name={kind === "payment" ? "qr" : "calendar"} /></i>
        <p><b>{title}</b><span>{status}</span>{time && <span>{timeOfDay(at)}</span>}</p>
        <p>{satang === undefined ? <b>{usdc(micro)} USDC</b> : <><b>฿{baht(satang)}</b><span>{usdc(micro)} USDC</span></>}</p>
      </Link>
    </li>
  );
}
