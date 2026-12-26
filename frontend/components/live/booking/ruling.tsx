"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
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
import { readEvidenceText, readStatus } from "@/lib/live/booking/api";
import { BOOKING_CHAIN_ID, bookingTxUrl, readEvidenceUri } from "@/lib/live/booking/chain";
import { claimOf, rulingTxOf } from "@/lib/live/booking/proof";
import { shares, STATUS } from "@/lib/live/booking/view";
import { BookingScreen, type Loaded } from "./parts";

export default function LiveRuling() {
  const { id } = useParams<{ id: string }>();
  return <BookingScreen id={id} title="Ruling" back={`/bookings/${id}`}>{(x) => <Ruling {...x} />}</BookingScreen>;
}

const WIDE = "(min-width: 56rem) min(37vw, 22rem), min(76vw, 22rem)";

/** Each is left out when it cannot be read. */
function useProof(id: Hex, ruled: boolean) {
  const client = usePublicClient({ chainId: BOOKING_CHAIN_ID });
  const tx = useQuery({
    queryKey: ["booking-ruling-tx", id], enabled: ruled, retry: 1,
    queryFn: async ({ signal }) => rulingTxOf(await readStatus(id, signal)) ?? null,
  });
  const claim = useQuery({
    queryKey: ["booking-claim", id], enabled: ruled && !!client, retry: 1,
    // Throws unless the link on chain is evidence of this booking on our API.
    queryFn: async ({ signal }) => claimOf(await readEvidenceText(id, await readEvidenceUri(client!, id), signal)) ?? null,
  });
  return { tx: tx.data ?? undefined, claim: claim.data ?? undefined };
}

function Ruling({ id, booking: b, item, who }: Loaded) {
  const back = `/bookings/${id}`;
  const paid = shares(b);
  const proof = useProof(id, b.status === STATUS.Ruled);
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
          {proof.claim && <div>
            <h2>{payer ? "What you claimed" : "What the payer claimed"}</h2>
            <blockquote style={{ margin: 0, padding: "var(--s2) 0 0", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{proof.claim}</blockquote>
          </div>}
          <p>Kleros ruling on Arbitrum Sepolia. On this test network, one AI juror has cast every vote in our disputes so far.</p>
          <ReferenceDetails rows={[["Kleros dispute ID", String(b.disputeId)], ["Booking ID", id], ["Ruling transaction", proof.tx, proof.tx && bookingTxUrl(proof.tx)]]} />
          <p>The court fee is not returned.</p>
          {QUICKPAY === "live" && <Link className="btn line wide" href="/demo#kleros">View testnet disputes</Link>}
          <Link className="btn go wide" href="/bookings" transitionTypes={["back"]}>Done</Link>
        </section>
      </main>
    </Screen>
  );
}
