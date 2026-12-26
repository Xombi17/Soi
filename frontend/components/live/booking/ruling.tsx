"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import lock from "@/art/lock.webp";
import passes from "@/art/passes.webp";
import torn from "@/art/torn.webp";
import { Missing, Rising } from "@/components/bookings";
import { ReferenceDetails } from "@/components/live/reference-details";
import { Art, Bar, Dot, Screen } from "@/components/soi";
import { QUICKPAY } from "@/lib/flags";
import { shares, STATUS } from "@/lib/live/booking/view";
import { BookingScreen, type Loaded } from "./parts";

export default function LiveRuling() {
  const { id } = useParams<{ id: string }>();
  return <BookingScreen id={id} title="Ruling" back={`/bookings/${id}`}>{(x) => <Ruling {...x} />}</BookingScreen>;
}

const WIDE = "(min-width: 56rem) min(37vw, 22rem), min(76vw, 22rem)";

function Ruling({ id, booking: b, item, who }: Loaded) {
  const back = `/bookings/${id}`;
  const paid = shares(b);
  if (b.status !== STATUS.Ruled || !paid) return (
    <Missing title="No ruling yet" href={back} link="Back to the booking">
      {b.status === STATUS.Disputed ? "The jurors have not decided yet. Look again later." : "This booking has no ruling."}
    </Missing>
  );

  const payer = who === "payer";
  const seller = who === "seller";
  const title = b.ruling === 3 ? "Split ruling" : b.ruling === 2 ? (payer ? "You were refunded" : "The payer was refunded") : seller ? "You were paid" : "The seller was paid";
  const line = b.ruling === 3 ? "The payment is split in half."
    : b.ruling === 2 ? (payer ? "The full payment came back to you." : "The full payment went back to the payer.")
    : b.ruling === 0 ? `The jurors did not decide, so ${seller ? "you receive" : "the seller receives"} the full payment.`
    : `The full payment went to ${seller ? "you" : "the seller"}.`;

  return (
    <Screen ground={b.ruling === 3 ? "ink" : "paper"} className="split bk-ruling">
      <Bar title="Ruling" back={back} here="bookings" />
      <main>
        <section className="split-lead">
          <h1>{title}<Dot /></h1>
          <p>{item}. {line}</p>
          {b.ruling === 3 ? <Art src={torn} first sizes={WIDE} /> : b.ruling === 2 ? <Art src={passes} first sizes={WIDE} /> : <Art src={lock} className="bk-lock" first sizes="(min-width: 56rem) 13rem, min(52vw, 13rem)" />}
        </section>
        <section className="split-body">
          <dl className="bk-shares">
            <div><dt>{payer ? "You" : "Payer"}</dt><dd><Rising micro={paid.payer} /></dd></div>
            <div><dt>{seller ? "You" : "Seller"}</dt><dd><Rising micro={paid.seller} /></dd></div>
          </dl>
          <div className="bk-bar" aria-hidden>
            <i style={{ flex: Number(paid.payer) }} /><i style={{ flex: Number(paid.seller) }} />
          </div>
          <p>Kleros ruling on Arbitrum Sepolia.</p>
          <ReferenceDetails rows={[["Kleros dispute ID", String(b.disputeId)], ["Booking ID", id]]} />
          <p>The court fee is not returned.</p>
          {QUICKPAY === "live" && <Link className="btn line wide" href="/demo#kleros">See the demo disputes</Link>}
          <Link className="btn go wide" href="/bookings" transitionTypes={["back"]}>Done</Link>
        </section>
      </main>
    </Screen>
  );
}
