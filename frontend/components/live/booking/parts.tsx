"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Hex } from "@ethcm/api";
import { Bar, Icon, Screen, Stopped } from "@/components/soi";
import { when as whenMs } from "@/lib/bookings";
import type { Outcome } from "@/lib/live/booking/action";
import { bookingTxUrl } from "@/lib/live/booking/chain";
import { ITEM_WITHOUT_TERMS, toBookingId } from "@/lib/live/booking/check";
import { useBooking } from "@/lib/live/booking/use-booking";
import { useStoredBookings } from "@/lib/live/booking/use-bookings";
import { chainNow, role, unoffered, type ChainBooking, type Role } from "@/lib/live/booking/view";
import { reasonWords } from "@/lib/live/booking/words";
import { useNow } from "@/lib/live/use-now";
import { useWallet } from "../connect";
import { useTerms } from "./terms";

export type Loaded = { id: Hex; booking: ChainBooking; item: string; who: Role; now: bigint; address?: Hex; refresh(): Promise<void> };

export const when = (seconds: bigint) => whenMs(Number(seconds) * 1000);
export const reportUntil = (b: ChainBooking) => b.serviceTime + b.complaintWindow;

/** Reads the booking for a route and shows the screen for it, or why there is none. */
export function BookingScreen({ id, title, back, children }: { id: string; title: string; back: string; children: (x: Loaded) => ReactNode }) {
  const valid = toBookingId(id);
  const { booking: chain, failed, refresh } = useBooking(id);
  const stored = useStoredBookings().find((b) => b.id === valid);
  const { address } = useWallet("booking");
  const now = chainNow(useNow(true));
  const booking = chain ?? (chain === null && stored ? unoffered(stored) : undefined);
  const kept = stored && stored.termsHash.toLowerCase() === booking?.termsHash.toLowerCase() ? stored.item : valid && ITEM_WITHOUT_TERMS[valid];
  const terms = useTerms(valid, booking?.termsHash, !kept);

  const special = (content: ReactNode) => (
    <Screen>
      <Bar title={title} back={back} here="bookings" />
      <main style={{ paddingTop: "var(--s4)" }}>{content}</main>
    </Screen>
  );
  const list = <Link className="btn ink" href="/bookings">See bookings</Link>;
  if (!valid) return special(<Stopped main title="Booking not found" action={list}>This link is not a booking. Check that you copied all of it.</Stopped>);
  if (!booking) {
    if (chain === null) return special(<Stopped main title="Booking not found" action={list}>The network has no booking at this link yet. If the payer has just paid, it appears here by itself.</Stopped>);
    if (failed) return special(<Stopped main title="Could not read the booking" action={<button type="button" className="btn ink" onClick={() => refresh()}>Try again</button>}>Check your connection.</Stopped>);
    return special(<><h1 className="sr">Booking</h1><button type="button" className="btn go wide" disabled aria-busy>Reading the booking <span className="spin" aria-hidden /></button></>);
  }
  return (
    <>
      {children({ id: valid, booking, item: kept ?? terms.item ?? "Booking", who: role(booking, address), now, address, refresh })}
      {failed && <p className="note" role="status" style={{ position: "sticky", bottom: "max(0.75rem, env(safe-area-inset-bottom))", margin: "0 0.75rem", zIndex: 5 }}><Icon name="alert" /><span>Could not update. These details may be old.</span></p>}
    </>
  );
}

/** What to say after a transaction that did not simply succeed. */
export function ActionNote({ outcome, txUrl = bookingTxUrl, network }: { outcome?: Outcome; txUrl?: (hash: Hex) => string; network?: string }) {
  if (!outcome || outcome.kind === "done") return null;
  const link = outcome.kind !== "declined" && outcome.hash;
  return (
    <>
      <p className="note" data-loud role="alert"><Icon name="alert" /><span>
        {outcome.kind === "declined" ? "You declined in your wallet. Nothing was sent."
          : outcome.kind === "refused" ? `It did not go through. ${reasonWords(outcome.reason, network)}`
          : "We could not confirm it. It may have been sent, and we are checking."}
      </span></p>
      {link && <a className="btn line wide" href={txUrl(link)} target="_blank" rel="noreferrer">View the transaction <Icon name="out" /></a>}
    </>
  );
}
