"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import lock from "@/art/lock.webp";
import passes from "@/art/passes.webp";
import torn from "@/art/torn.webp";
import { Missing, NotFound, Rising, useBookings } from "@/components/bookings";
import { Art, Bar, Dot, Screen } from "@/components/soi";
import { COURT_FEE, ITEMS, shares } from "@/lib/bookings";

export default function RulingScreen() {
  const { id } = useParams<{ id: string }>();
  const { bookings } = useBookings();
  const b = bookings.find((x) => x.id === id);
  if (!b) return <NotFound />;
  const paid = shares(b);
  if (b.status !== "ruled" || !paid) return <Missing title="No ruling yet" href={`/bookings/${b.id}`} link="Back to the booking">This booking has no ruling.</Missing>;

  const title = b.ruling === 3 ? "Split ruling" : b.ruling === 2 ? "You were refunded" : "The seller was paid";
  const line = b.ruling === 3 ? "The payment is split in half." : b.ruling === 2 ? "The full payment came back to you."
    : b.ruling === 0 ? "The jurors did not pick a side, so the seller receives the full payment." : "The full payment went to the seller.";

  return (
    <Screen ground={b.ruling === 3 ? "ink" : "paper"} className="split bk-ruling">
      <Bar title="Ruling" back={`/bookings/${b.id}`} here="bookings" />
      <main>
        <section className="split-lead">
          <h1>{title}<Dot /></h1>
          <p>{ITEMS[b.itemId].name}. {line}</p>
          {b.ruling === 3 ? <Art src={torn} first sizes="(min-width: 56rem) min(37vw, 22rem), min(76vw, 22rem)" /> : b.ruling === 2 ? <Art src={passes} first sizes="(min-width: 56rem) min(37vw, 22rem), min(76vw, 22rem)" /> : <Art src={lock} className="bk-lock" first sizes="(min-width: 56rem) 13rem, min(52vw, 13rem)" />}
        </section>
        <section className="split-body">
          <dl className="bk-shares">
            <div><dt>You</dt><dd><Rising micro={paid.payer} /></dd></div>
            <div><dt>Seller</dt><dd><Rising micro={paid.seller} /></dd></div>
          </dl>
          <div className="bk-bar" aria-hidden>
            <i style={{ flex: Number(paid.payer) }} /><i style={{ flex: Number(paid.seller) }} />
          </div>
          <p>Kleros jurors decide. In this demo you picked the result.</p>
          <p>The {COURT_FEE} court fee is not returned.</p>
          <Link className="btn go wide" href="/bookings" transitionTypes={["back"]}>Done</Link>
        </section>
      </main>
    </Screen>
  );
}
