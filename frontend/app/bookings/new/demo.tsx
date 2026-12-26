"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import cooking from "@/art/class.webp";
import passes from "@/art/passes.webp";
import scooter from "@/art/scooter.webp";
import { Missing, useBookings, useNow, WalletSheet } from "@/components/bookings";
import { Art, Bar, Dot, Icon, Note, Rows, Screen, Stopped } from "@/components/soi";
import { toast } from "@/components/toast";
import { TokenPicker } from "@/components/token";
import { acceptBy, COMPLAINT_MS, isItemId, ITEMS, toLocalInput, tomorrowAtTen, when, type ItemId } from "@/lib/bookings";
import { usdc } from "@/lib/money";
import { useStore } from "@/lib/store";
import { canCover, format, payLabel, TOKENS, tokensFor } from "@/lib/tokens";

const PICTURES = { cooking, scooter, tour: passes };

export default function DemoNewBooking() {
  return <Suspense fallback={<Screen><Bar title="Review booking" back="/bookings" here="bookings" /><main><h1 className="sr">Review booking</h1></main></Screen>}><Choose /></Suspense>;
}

function Choose() {
  const id = useSearchParams().get("item");
  if (!isItemId(id)) return <Missing title="Pick an experience" href="/bookings" link="See experiences">That listing does not exist.</Missing>;
  return <Review key={id} id={id} />;
}

function Review({ id }: { id: ItemId }) {
  const item = ITEMS[id];
  const { wallet, balances, payWith, setPayWith, connect } = useStore();
  const { hold } = useBookings();
  const router = useRouter();
  const now = useNow();
  const [time, setTime] = useState("");
  const [asking, setAsking] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [sent, setSent] = useState(false);
  // Set after mount: the server does not know the visitor's time zone.
  useEffect(() => setTime(toLocalInput(tomorrowAtTen(Date.now()))), []);

  const start = time ? new Date(time).getTime() : Number.NaN;
  const future = start > now;
  const price = `${usdc(item.amount)} USDC`;
  const swapped = payWith !== "USDC";
  const pay = payLabel(item.amount, payWith);
  const have = payWith === "USDC" ? wallet.usdcMicro : balances[payWith];
  const short = !sent && wallet.connected && !canCover(have, item.amount, payWith);

  const approve = () => {
    setAsking(false);
    if (!(start > Date.now())) return;
    setSent(true);
    router.push(`/bookings/${hold(id, start, payWith)}`);
    toast("Demo booking held", "calendar");
  };
  const payInUsdc = () => { setPayWith("USDC"); toast(`Paying with ${TOKENS.USDC.name}`, "wallet"); };
  const join = () => { connect(); toast("Wallet connected", "wallet"); };

  return (
    <Screen className="split">
      <Bar title="Review booking" back="/bookings" here="bookings" />
      <main>
        <section className="split-lead">
          <h1>Review booking<Dot /></h1>
          <p className="bk-lead-line">Check the details, then put the payment on hold.</p>
          <Art src={PICTURES[id]} className="bk-art" first sizes="(min-width: 56rem) min(37vw, 22rem), min(76vw, 22rem)" />
        </section>
        <section className="split-body">
          <div className="bk-item"><h2>{item.name}</h2><p>{item.line}</p></div>
          <label className="field">
            <span>{id === "scooter" ? "Pick-up date and time, for one day" : "Date and time"}</span>
            <input type="datetime-local" required value={time} min={toLocalInput(now)} onChange={(e) => setTime(e.target.value)} aria-invalid={time !== "" && !future} data-valid={future || undefined} aria-describedby="time-help" />
            <small id="time-help" data-over={(time !== "" && !future) || undefined}>{time !== "" && !future ? "Pick a time in the future." : "In your local time."}</small>
          </label>
          <Rows rows={[
            ["wallet", "Amount", price],
            ["network", "Network", "Arbitrum"],
            ["clock", "Seller accepts by", future ? when(acceptBy(start, now)) : "Pick a time"],
            ["alert", "Report a problem until", future ? when(start + COMPLAINT_MS) : "Pick a time"],
          ]} />
          {wallet.connected && <TokenPicker usdcMicro={item.amount} />}
          <Note icon="clock">The contract holds your USDC until 24 hours after the start time, or until you release it.{swapped && " Refunds come back as USDC."}</Note>
          <div role="alert">
            {short ? (swapped
                ? <Stopped title={`You need ${format(tokensFor(item.amount, payWith) - have, payWith, true)} more ${payWith}`} action={<button className="btn ink" onClick={payInUsdc}>Pay with USDC</button>}>You have {format(have, payWith)} {payWith}. Nothing was sent.</Stopped>
                : <Stopped title={`You need ${usdc(item.amount - wallet.usdcMicro)} more USDC`} action={<Link className="btn ink" href="/top-up">Top up</Link>}>You have {usdc(wallet.usdcMicro)}. Nothing was sent.</Stopped>)
              : declined ? <Stopped title="You declined in your wallet" action={<button className="btn ink" onClick={() => setDeclined(false)}>Try again</button>}>Nothing was sent.</Stopped>
              : null}
          </div>
          {!wallet.connected ? <button className="btn go wide" onClick={join}>Connect wallet</button>
            : !short && !declined && <button className="btn go wide" disabled={!future || sent} aria-busy={asking || sent} onClick={() => setAsking(true)}>Hold {pay} {asking || sent ? <span className="spin" aria-hidden /> : <Icon name="go" />}</button>}
        </section>
      </main>
      <WalletSheet open={asking} title={`Approve ${pay}?`} confirm="Approve" onConfirm={approve} onDecline={() => { setAsking(false); setDeclined(true); }}>
        <p>This stands in for your wallet app. {swapped && `Your ${payWith} is swapped to ${price} first (simulated). `}It holds a simulated payment for the {item.name.toLowerCase()}, and nothing leaves your wallet.{swapped && " Refunds come back as USDC."}</p>
      </WalletSheet>
    </Screen>
  );
}
