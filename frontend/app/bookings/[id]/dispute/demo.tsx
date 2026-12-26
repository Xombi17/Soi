"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import scales from "@/art/scales.webp";
import { Missing, NotFound, useBookings, useNow, WalletSheet } from "@/components/bookings";
import { Art, Bar, Dot, Icon, Note, Rows, Screen, Stopped } from "@/components/soi";
import { toast } from "@/components/toast";
import { canReport, COURT_FEE, dispute, EVIDENCE_MAX, ITEMS, when } from "@/lib/bookings";
import { usdc } from "@/lib/money";
import { useStore } from "@/lib/store";

export default function DemoDispute() {
  const { id } = useParams<{ id: string }>();
  const { bookings, act } = useBookings();
  const { wallet, connect } = useStore();
  const router = useRouter();
  const now = useNow();
  const [text, setText] = useState("");
  const [review, setReview] = useState(false);
  const [asking, setAsking] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [filed, setFiled] = useState(false);
  const b = bookings.find((x) => x.id === id);
  if (!b) return <NotFound />;
  if (!filed && !canReport(b, now)) return <Missing title="You cannot report this now" href={`/bookings/${b.id}`} link="Back to the booking">A problem can be reported after the seller accepts, and until 24 hours after the start time.</Missing>;

  const item = ITEMS[b.itemId];
  const price = `${usdc(b.amount)} USDC`;
  const back = `/bookings/${b.id}`;

  const file = () => {
    setAsking(false);
    setFiled(true);
    act(b.id, (x, t) => dispute(x, "payer", text, t));
    router.replace(back, { transitionTypes: ["back"] });
    toast("Demo dispute filed", "file");
  };
  const join = () => { connect(); toast("Wallet connected", "wallet"); };

  if (!review) return (
    <Screen className="split">
      <Bar title="Report" back={back} here="bookings" />
      <main>
        <section className="split-lead">
          <h1>Report a problem<Dot /></h1>
          <p className="bk-lead-line">If the booking was not delivered as described, independent jurors can decide who gets the money.</p>
          <div className="bk-card"><Icon name={item.icon} /><p><b>{item.name}</b><span>{when(b.serviceTime)}</span></p></div>
        </section>
        <section className="split-body">
          <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) setReview(true); else setText(""); }}>
            <label className="field">
              <span>What happened</span>
              <textarea required maxLength={EVIDENCE_MAX} value={text} onChange={(e) => setText(e.target.value)} data-valid={text.trim() ? true : undefined} placeholder="For example: the class was cancelled and nobody told me." aria-describedby="count" />
              <small id="count">{text.length} / {EVIDENCE_MAX}</small>
            </label>
            <Note>What you write becomes public, as evidence for the jurors. Leave out private details.</Note>
            <button className="btn go wide">Review dispute <Icon name="go" /></button>
          </form>
        </section>
      </main>
    </Screen>
  );

  return (
    <Screen className="split">
      <Bar title="Review dispute" back={back} here="bookings" />
      <main>
        <section className="split-lead">
          <Art src={scales} className="bk-art" first sizes="(min-width: 56rem) min(37vw, 22rem), min(76vw, 22rem)" />
          <h1>Review dispute<Dot /></h1>
        </section>
        <section className="split-body">
          <Rows rows={[
            ["file", "Booking", item.name],
            ["wallet", "Held by the contract", price],
            ["network", "Network", "Arbitrum"],
            ["fee", "Court fee", COURT_FEE],
          ]} />
          <Note loud>You pay this fee even if you win.</Note>
          <p className="bk-under">Your description becomes public. This is a demo, so nothing is sent.</p>
          <div role="alert">
            {!wallet.connected ? null
              : !wallet.hasGas ? <Stopped title="You need a little ETH" action={<Link className="btn ink" href="/top-up#gas">Get ETH</Link>}>The court fee is paid in ETH, not USDC. Nothing was sent.</Stopped>
              : declined ? <Stopped title="You declined in your wallet" action={<button className="btn ink" onClick={() => setDeclined(false)}>Try again</button>}>Nothing was sent.</Stopped>
              : null}
          </div>
          {!wallet.connected ? <button className="btn go wide" onClick={join}>Connect wallet</button>
            : wallet.hasGas && !declined && <button className="btn go wide" disabled={filed} aria-busy={asking || filed} onClick={() => setAsking(true)}>File dispute {asking || filed ? <span className="spin" aria-hidden /> : <Icon name="go" />}</button>}
          <button className="btn line wide" onClick={() => setReview(false)}>Edit what you wrote</button>
        </section>
      </main>
      <WalletSheet open={asking} title={`Pay ${COURT_FEE}?`} confirm="Approve" onConfirm={file} onDecline={() => { setAsking(false); setDeclined(true); }}>
        <p>This stands in for your wallet app. It files a simulated dispute over {price}, and nothing leaves your wallet.</p>
      </WalletSheet>
    </Screen>
  );
}
