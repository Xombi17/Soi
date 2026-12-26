"use client";
import Link from "next/link";
import scooter from "@/art/scooter.webp";
import { useBookings, useNow } from "@/components/bookings";
import { Art, Bar, Dot, Icon, Note, Screen, Tabs } from "@/components/soi";
import { ITEMS, statusWords, when, type ItemId } from "@/lib/bookings";
import { usdc } from "@/lib/money";

export default function DemoBookings() {
  const { bookings } = useBookings();
  const now = useNow();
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
          <Note>Sample listings only. No reservation is made.</Note>
          {bookings.length > 0 && <>
            <h2 className="bk-sub">Your bookings</h2>
            <ul className="bk-mine">
              {bookings.map((b) => (
                <li key={b.id}><Link href={`/bookings/${b.id}`}>
                  <p><b>{ITEMS[b.itemId].name}</b><span>{when(b.serviceTime)}</span><span>{statusWords(b, now)}</span></p>
                  <Icon name="go" />
                </Link></li>
              ))}
            </ul>
          </>}
        </section>
      </main>
      <Tabs here="bookings" />
    </Screen>
  );
}
