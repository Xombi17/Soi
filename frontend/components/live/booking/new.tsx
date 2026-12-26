"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { parseEther } from "viem";
import cooking from "@/art/class.webp";
import passes from "@/art/passes.webp";
import scooter from "@/art/scooter.webp";
import { Missing } from "@/components/bookings";
import { Art, Bar, Dot, Icon, Note, Rows, Screen, Stopped } from "@/components/soi";
import { acceptBy, COMPLAINT_MS, isItemId, ITEMS, toLocalInput, tomorrowAtTen, when, type ItemId } from "@/lib/bookings";
import { ApiFailure, type ApiFailureCode } from "@/lib/live/api";
import { createBooking, readTerms } from "@/lib/live/booking/api";
import { DEMO_SELLER } from "@/lib/live/booking/chain";
import { checkCreated, termsMatch, termsSay } from "@/lib/live/booking/check";
import { saveBooking } from "@/lib/live/booking/store";
import { useNow } from "@/lib/live/use-now";
import { usdc } from "@/lib/money";
import { ConnectButton, useWallet } from "../connect";
import { MoveLink } from "../move-link";

const PICTURES = { cooking, scooter, tour: passes };
/** Enough for the two transactions of a booking. */
const MIN_ETH = parseEther("0.0002");

export default function NewBooking() {
  return <Suspense fallback={<Screen><Bar title="Review" back="/bookings" here="bookings" /><main><h1 className="sr">Review booking</h1></main></Screen>}><Choose /></Suspense>;
}

function Choose() {
  const id = useSearchParams().get("item");
  if (!isItemId(id)) return <Missing title="Pick an experience" href="/bookings" link="See experiences">That listing does not exist.</Missing>;
  return <Review key={id} id={id} />;
}

const apiWords = (code?: ApiFailureCode) =>
  code === "NOT_ALLOWED" ? "The server does not accept this booking. Check the time and try again."
  : code === "OVER_CAP" ? "That is over the 5 USDC limit."
  : code === "BUSY" ? "The server is busy. Try again in a minute."
  : "Could not make the booking. Try again.";

function Review({ id }: { id: ItemId }) {
  const item = ITEMS[id];
  const wallet = useWallet("booking");
  const router = useRouter();
  const now = useNow(true);
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [stayed, setStayed] = useState(false);
  // Set after mount: the server does not know the visitor's time zone.
  useEffect(() => setTime(toLocalInput(tomorrowAtTen(Date.now()))), []);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  // Each request makes a booking, and state alone lets a second tap in.
  const working = useRef(false);

  const start = time ? new Date(time).getTime() : Number.NaN;
  const future = start > now;
  const price = `${usdc(item.amount)} USDC`;

  const create = async () => {
    if (working.current || !(start > Date.now())) return;
    working.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      const serviceTime = Math.floor(start / 1000);
      const response = await createBooking({ itemRef: item.name, seller: DEMO_SELLER, amountUsdc: usdc(item.amount), serviceTime });
      const made = checkCreated(response, { serviceTime });
      const booking = { ...made, item: item.name, seller: DEMO_SELLER, amount: item.amount };
      const terms = await readTerms(made.id);
      if (!termsMatch(terms, made.termsHash) || !termsSay(terms, booking)) throw new Error("terms do not match");
      saveBooking({ ...booking, createdAt: Date.now() });
      // Stays busy: the next screen takes over.
      if (mounted.current) router.push(`/bookings/${made.id}`);
    } catch (error) {
      setFailure(apiWords(error instanceof ApiFailure ? error.code : undefined));
      working.current = false;
      setBusy(false);
    }
  };

  const recheck = <button type="button" className="btn line" onClick={() => wallet.refresh()}>Check again</button>;
  const topUp = (label: string) => <><Link className="btn ink" href={"/top-up#bookings"}>{label}</Link>{recheck}</>;
  // One blocking problem at a time, in the order the person can fix them.
  const problem =
    !wallet.ready ? null
    : !wallet.address ? <Stopped title="Connect your wallet" action={<ConnectButton className="btn ink" />}>Nothing is sent yet.</Stopped>
    : !wallet.rightChain ? <Stopped title="Wrong network" action={<button type="button" className="btn ink" onClick={async () => { setStayed(false); setStayed(!(await wallet.switchChain())); }}>Switch network</button>}>{stayed ? "The network did not change. Switch to Arbitrum Sepolia in your wallet." : "Bookings use Arbitrum Sepolia, a test network."}</Stopped>
    : wallet.failed ? <Stopped title="Could not read your wallet" action={recheck}>Nothing was sent.</Stopped>
    : wallet.usdc === undefined || wallet.eth === undefined ? null
    : wallet.usdc < item.amount ? <Stopped title={`You need ${usdc(item.amount - wallet.usdc)} more test USDC`} action={<><MoveLink to="arbitrum" short={item.amount - wallet.usdc} />{topUp("Get test USDC")}</>}>Nothing was sent.</Stopped>
    : wallet.eth < MIN_ETH ? <Stopped title="You need a little test ETH" action={topUp("Get test ETH")}>The network fee is paid in ETH, not USDC.</Stopped>
    : null;
  const checking = !wallet.ready || (wallet.rightChain && !wallet.failed && (wallet.usdc === undefined || wallet.eth === undefined));

  return (
    <Screen className="split">
      <Bar title="Review" back="/bookings" here="bookings" />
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
            ["network", "Network", "Arbitrum Sepolia (test)"],
            ["clock", "Seller accepts by", future ? when(acceptBy(start, now)) : "Pick a time"],
            ["alert", "Report a problem until", future ? when(start + COMPLAINT_MS) : "Pick a time"],
          ]} />
          <Note icon="clock">Next you read the terms. Then your wallet asks twice: to allow the USDC, and to hold it. Continue does not open your wallet.</Note>
          <div role="alert">
            {problem}
            {failure && !busy && <p className="note" data-loud><Icon name="alert" /><span>{failure} Nothing was sent.</span></p>}
          </div>
          {!problem && (checking
            ? <button type="button" className="btn go wide" disabled aria-busy>Checking your wallet <span className="spin" aria-hidden /></button>
            : <button type="button" className="btn go wide" disabled={!future || busy} aria-busy={busy} onClick={create}>{busy ? <>Making your booking <span className="spin" aria-hidden /></> : <>Continue <Icon name="go" /></>}</button>)}
        </section>
      </main>
    </Screen>
  );
}
