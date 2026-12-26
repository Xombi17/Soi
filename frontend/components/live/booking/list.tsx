"use client";
import Link from "next/link";
import scooter from "@/art/scooter.webp";
import { Art, Bar, Dot, Icon, Note, Screen, Tabs } from "@/components/soi";
import { ITEMS, type ItemId } from "@/lib/bookings";
import type { StoredBooking } from "@/lib/live/booking/store";
import { useBooking } from "@/lib/live/booking/use-booking";
import { useStoredBookings } from "@/lib/live/booking/use-bookings";
import { chainNow, role, statusWords, unoffered } from "@/lib/live/booking/view";
import { useNow } from "@/lib/live/use-now";
import { usdc } from "@/lib/money";
import { useWallet } from "../connect";
import { when } from "./parts";

export default function Bookings() {
  const bookings = useStoredBookings();
  return (
    <Screen className="split">
      <Bar title="Bookings" back="/wallet" here="bookings" />
      <main>
        <section className="split-lead">
          <h1>Book local experiences in Chiang Mai<Dot /></h1>
          <p className="bk-lead-line">You pay now. The seller is paid after it happens.</p>
          <Art src={scooter} className="bk-art" first sizes="(min-width: 56rem) min(37vw, 22rem), min(76vw, 22rem)" />
        </section>
        <section className="split-body">
          <ul className="bk-choices">
            {(Object.keys(ITEMS) as ItemId[]).map((id) => {
              const item = ITEMS[id];
              return (
                <li key={id}><Link href={`/bookings/new?item=${id}`} data-item={id}>
                  <Icon name={item.icon} />
                  <p><b>{item.name}</b><span>{item.line}</span><strong>{usdc(item.amount)} USDC {item.unit}</strong></p>
                  <Icon name="go" />
                </Link></li>
              );
            })}
          </ul>
          <Note>Sample listings. You pay test USDC on Arbitrum Sepolia, a test network. It has no value.</Note>
          {bookings.length > 0 && <>
            <h2 className="bk-sub">Your bookings</h2>
            <ul className="bk-mine">{bookings.map((b) => <Row key={b.id} stored={b} />)}</ul>
          </>}
        </section>
      </main>
      <Tabs here="bookings" />
    </Screen>
  );
}

function Row({ stored }: { stored: StoredBooking }) {
  const { booking, failed } = useBooking(stored.id);
  const { address } = useWallet("booking");
  const now = chainNow(useNow(true));
  const b = booking ?? (booking === null ? unoffered(stored) : undefined);
  const status = b ? `${statusWords(b, role(b, address), now)}${failed ? " (may be old)" : ""}` : failed ? "Could not read the status" : "Reading the status";
  return (
    <li><Link href={`/bookings/${stored.id}`}>
      <p><b>{stored.item}</b><span>{when(stored.serviceTime)}</span><span>{status}</span></p>
      <Icon name="go" />
    </Link></li>
  );
}
