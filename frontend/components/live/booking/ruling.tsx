"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Hex } from "@ethcm/api";
import { usePublicClient } from "wagmi";
import lock from "@/art/lock.webp";
import passes from "@/art/passes.webp";
import torn from "@/art/torn.webp";
import { Missing, Rising } from "@/components/bookings";
import { ReferenceDetails } from "@/components/live/reference-details";
import { Art, Bar, Dot, Screen } from "@/components/soi";
import { QUICKPAY } from "@/lib/flags";
import { BOOKING_CHAIN_ID, bookingTxUrl, readCase, readRulingTx } from "@/lib/live/booking/chain";
import { shares, STATUS, type ChainBooking, type Role } from "@/lib/live/booking/view";
import { BookingScreen, type Loaded } from "./parts";

export default function LiveRuling() {
  const { id } = useParams<{ id: string }>();
  return <BookingScreen id={id} title="Ruling" back={`/bookings/${id}`}>{(x) => <Ruling {...x} />}</BookingScreen>;
}

const WIDE = "(min-width: 56rem) min(37vw, 22rem), min(76vw, 22rem)";

function useProof(id: Hex, booking: ChainBooking) {
  const client = usePublicClient({ chainId: BOOKING_CHAIN_ID });
  const { disputeId, payer, seller, ruling } = booking;
  const enabled = booking.status === STATUS.Ruled && !!client;
  const tx = useQuery({ queryKey: ["booking-ruling-tx", id], enabled, retry: 1, queryFn: () => readRulingTx(client!, id) });
  const court = useQuery({
    queryKey: ["booking-case", id, String(disputeId), ruling], enabled, retry: 1,
    queryFn: () => readCase(client!, { disputeId, payer, seller, ruling }),
  });
  return { tx, court };
}

const Quote = ({ children }: { children: ReactNode }) => (
  <blockquote style={{ margin: 0, padding: "var(--s2) 0 0", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{children}</blockquote>
);

const OPTION = ["", "pays the seller", "refunds the payer", "splits the payment"];

/** Everything here was written by others, so it stays plain text. */
function Case({ proof: { tx, court }, ruling, who }: { proof: ReturnType<typeof useProof>; ruling: number; who: Role }) {
  const found = court.data;
  return (
    <>
      {found?.claim && <div>
        <h2>{who === "payer" ? "What you claimed" : "What the payer claimed"}</h2>
        <Quote>{found.claim}</Quote>
      </div>}
      {found && (found.statement || !found.late.some((l) => l.by === "seller")) && <div>
        <h2>{who === "seller" ? "What you said" : "What the seller said"}</h2>
        {found.statement ? <Quote>{found.statement}</Quote> : <p style={{ paddingTop: "var(--s2)" }}>{who === "seller" ? "You" : "The seller"} sent no statement to the court.</p>}
      </div>}
      {found?.reason && <div>
        <h2>Why the court ruled this way</h2>
        <Quote>{found.reason}</Quote>
        <p className="bk-under">The juror&apos;s own words. {ruling === 0 ? "The court refused to rule, which pays the seller." : `Option ${ruling} ${OPTION[ruling]}.`}</p>
        {found.reasoning!.length > found.reason.length && <details className="bk-evidence"><summary>Read the juror&apos;s full reasoning</summary><p>{found.reasoning}</p></details>}
      </div>}
      {found?.late.map((l, i) => <div key={i}>
        <h2>Sent after the vote</h2>
        <Quote>{l.text}</Quote>
        <p className="bk-under">The {l.by} sent this after the juror had voted.</p>
      </div>)}
      {(tx.isPending || court.isPending) && <p className="bk-under" role="status">Reading the case from the network</p>}
      {(tx.isError || court.isError) && <div>
        <p role="alert">Could not read the case from the network.</p>
        <button type="button" className="btn line small" onClick={() => { if (tx.isError) void tx.refetch(); if (court.isError) void court.refetch(); }}>Try again</button>
      </div>}
    </>
  );
}

function Ruling({ id, booking: b, item, who }: Loaded) {
  const back = `/bookings/${id}`;
  const paid = shares(b);
  const proof = useProof(id, b);
  if (b.status !== STATUS.Ruled || !paid) return (
    <Missing title="No ruling yet" href={back} link="Back to the booking">
      {b.status === STATUS.Disputed ? "The court has not decided yet. Look again later." : "This booking has no ruling."}
    </Missing>
  );

  const payer = who === "payer";
  const seller = who === "seller";
  const title = b.ruling === 3 ? "Split ruling" : b.ruling === 2 ? (payer ? "You were refunded" : "The payer was refunded") : seller ? "You were paid" : "The seller was paid";
  const line = b.ruling === 3 ? "The payment is split in half."
    : b.ruling === 2 ? (payer ? "The full payment came back to you." : "The full payment went back to the payer.")
    : b.ruling === 0 ? `The court did not decide, so ${seller ? "you receive" : "the seller receives"} the full payment.`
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
          <Case proof={proof} ruling={b.ruling} who={who} />
          <p>Kleros ruling on Arbitrum Sepolia. On this test network, one AI juror has cast every vote in our disputes so far.</p>
          <ReferenceDetails rows={[["Kleros dispute ID", String(b.disputeId)], ["Booking ID", id], ["Ruling transaction", proof.tx.data ?? undefined, proof.tx.data ? bookingTxUrl(proof.tx.data) : undefined]]} />
          <p>The court fee is not returned.</p>
          {QUICKPAY === "live" && <Link className="btn line wide" href="/demo#kleros">View testnet disputes</Link>}
          <Link className="btn go wide" href="/bookings" transitionTypes={["back"]}>Done</Link>
        </section>
      </main>
    </Screen>
  );
}
