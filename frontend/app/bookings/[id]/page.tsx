"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import lock from "@/art/lock.webp";
import scales from "@/art/scales.webp";
import { NotFound, useBookings, useNow, WalletSheet } from "@/components/bookings";
import { Art, Bar, Dot, Icon, Note, Screen, Stopped, Track, type Step } from "@/components/soi";
import {
  accept, acceptMissed, canReport, cancel, clock, ITEMS, jumpTo, release, reportUntil, rule, shares, statusWords, when, type Booking,
} from "@/lib/bookings";
import { usdc } from "@/lib/money";

/** The page clock can be a second behind, so demo jumps land this far past the moment they aim for. */
const TICK = 1_000;

function steps(b: Booking, now: number): Step[] {
  if (b.status === "disputed") return [
    { title: "Filed", note: when(b.disputedAt!), state: "done" },
    { title: "Evidence submitted", note: "Your description of what happened", state: "done" },
    { title: "Ruling pending", note: "Jurors read the evidence and decide", state: "now" },
  ];
  const at = clock(b, now);
  const accepted = b.status === "accepted";
  const missed = acceptMissed(b, now);
  const started = accepted && at >= b.serviceTime;
  const over = accepted && at > reportUntil(b);
  return [
    { title: "Offered", note: `You put the money on hold, ${when(b.offeredAt)}`, state: "done" },
    { title: "Accepted", state: accepted ? "done" : missed ? "stopped" : "now",
      note: accepted ? when(b.acceptedAt!) : missed ? "The seller did not answer in time" : `The seller has until ${when(b.acceptDeadline)}` },
    { title: "Start time", note: when(b.serviceTime), state: started ? "done" : accepted ? "now" : "next" },
    { title: "24-hour review", state: over ? "done" : started ? "now" : "next",
      note: over ? "Reporting is closed" : `Report a problem until ${when(reportUntil(b))}` },
  ];
}

export default function Detail() {
  const { id } = useParams<{ id: string }>();
  const { bookings, act } = useBookings();
  const now = useNow();
  const [asking, setAsking] = useState(false);
  const [declined, setDeclined] = useState(false);
  const b = bookings.find((x) => x.id === id);
  if (!b) return <NotFound />;

  const price = `${usdc(b.amount)} USDC`;
  const paid = shares(b);
  const missed = acceptMissed(b, now);
  const open = canReport(b, now);
  const disputed = b.status === "disputed";

  const controls: [string, (x: Booking, t: number) => Booking][] =
    b.status === "offered" && !missed ? [
      ["Seller accepts", accept],
      ["Seller misses the deadline", (x, t) => jumpTo(x, x.acceptDeadline + TICK, t)],
    ] : b.status === "accepted" ? [
      ...(clock(b, now) < b.serviceTime ? [["Jump to start time", (x: Booking, t: number) => jumpTo(x, x.serviceTime + TICK, t)] as [string, (x: Booking, t: number) => Booking]] : []),
      open ? ["Let 24 hours pass", (x, t) => jumpTo(x, reportUntil(x) + TICK, t)] : ["Someone else releases the payment", (x, t) => release(x, "other", t)],
    ] : disputed ? [
      ["Seller wins", (x) => rule(x, 1)],
      ["You win", (x) => rule(x, 2)],
      ["Split", (x) => rule(x, 3)],
    ] : [];

  return (
    <Screen className="split">
      <Bar title="Booking" back="/bookings" here="bookings" />
      <main>
        <section className="split-lead">
          {disputed
            ? <><h1>In dispute<Dot /></h1><Art src={scales} className="bk-art" first /></>
            : <div className="bk-head"><h1>Booking detail<Dot /></h1><Art src={lock} first /></div>}
          <p className={disputed ? "sr" : "bk-pill"} role="status">{statusWords(b, now)}</p>
          <div>
            <p className="bk-amount">{price}</p>
            <p className="bk-under">{ITEMS[b.itemId].name}, {when(b.serviceTime)}. {paid ? "No longer held." : "Held by the contract."}</p>
          </div>
        </section>
        <section className="split-body">
          {!paid && <Track steps={steps(b, now)} />}

          {b.status === "offered" && (missed
            ? <><Stopped title="The seller did not answer">You can take your money back now.</Stopped>
                <button className="btn go wide" onClick={() => act(b.id, (x, t) => cancel(x, "payer", t))}>Cancel and get {price} back</button></>
            : <Note icon="clock">Waiting for the seller to accept. If they do not answer in time, you can take your money back.</Note>)}

          {b.status === "accepted" && <>
            {!open && <Note>The 24 hours are over, so you can no longer report a problem. Anyone can now release the payment to the seller.</Note>}
            <div role="alert">{declined && <Stopped title="You declined in your wallet">Nothing was sent.</Stopped>}</div>
            <button className="btn go wide" onClick={() => { setDeclined(false); setAsking(true); }}>Release payment <Icon name="go" /></button>
            {open && <Link className="btn ink wide" href={`/bookings/${b.id}/dispute`}>Report a problem</Link>}
          </>}

          {disputed && <details className="bk-evidence"><summary>What you wrote</summary><p>{b.evidence}</p></details>}

          {paid && <div className="after">
            <p>{paid.payer === 0n ? `The seller received ${price} in this demo.`
              : paid.seller === 0n ? `${price} is back in your wallet.`
              : `${usdc(paid.payer)} USDC is back in your wallet and the seller received ${usdc(paid.seller)} USDC.`}</p>
            {b.status === "ruled" && <Link className="btn line wide" href={`/bookings/${b.id}/ruling`}>See the ruling <Icon name="out" /></Link>}
            <Link className="btn go wide" href="/bookings">Done</Link>
          </div>}

          {controls.length > 0 && <details className="bk-demo">
            <summary>Demo controls</summary>
            <p>{disputed ? "Pick the ruling the jurors give." : "Play the seller and move this booking's clock."}</p>
            <div>{controls.map(([label, change]) => <button key={label} type="button" onClick={() => { setDeclined(false); act(b.id, change); }}>{label}</button>)}</div>
          </details>}
        </section>
      </main>
      <WalletSheet open={asking && b.status === "accepted"} title={`Release ${price}?`} confirm="Release payment" decline="Decline"
        onConfirm={() => { setAsking(false); act(b.id, (x, t) => release(x, "payer", t)); }}
        onDecline={() => { setAsking(false); setDeclined(true); }}>
        <p>This pays the seller and cannot be undone. You will not be able to report a problem afterwards.</p>
        <p>This stands in for your wallet app. Nothing is sent.</p>
      </WalletSheet>
    </Screen>
  );
}
