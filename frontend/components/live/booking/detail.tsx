"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { usePublicClient, useReadContract } from "wagmi";
import lock from "@/art/lock.webp";
import scales from "@/art/scales.webp";
import { WalletSheet } from "@/components/bookings";
import { Art, Bar, Dot, Icon, Note, Rows, Screen, Stopped, Track, type Step } from "@/components/soi";
import { USDC_ABI } from "@/lib/live/abi";
import { acceptCall, approveCall, cancelCall, offerCall, releaseCall } from "@/lib/live/booking/calls";
import { BOOKING_ADDRESS, BOOKING_CHAIN_ID, BOOKING_USDC_ADDRESS, DEMO_SELLER } from "@/lib/live/booking/chain";
import { itemIdOf } from "@/lib/live/booking/check";
import { shouldAsk } from "@/lib/live/booking/seller";
import { getBooking, saveBooking, type StoredBooking } from "@/lib/live/booking/store";
import { useStoredBookings } from "@/lib/live/booking/use-bookings";
import { actions, shares, STATUS, statusWords } from "@/lib/live/booking/view";
import { usdc } from "@/lib/money";
import { shortAddress, useWallet } from "../connect";
import { Copy } from "../copy";
import { MoveLink } from "../move-link";
import { Evidence, useEvidence } from "./evidence";
import { BookingScreen, reportUntil, when, type Loaded } from "./parts";
import { SellerAgent, SellerChecks, useSellerAgent, type Asked } from "./seller";
import { Gate, SendButton, useSend } from "./send";
import { Terms } from "./terms";

const ALLOWANCE_WAIT_MS = 60_000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export default function Detail() {
  const { id } = useParams<{ id: string }>();
  return <BookingScreen id={id} title="Booking" back="/bookings">{(x) => <Booking key={x.id} {...x} />}</BookingScreen>;
}

const span = (seconds: bigint) =>
  seconds % 3600n === 0n ? `${seconds / 3600n}-hour` : `${seconds / 60n}-minute`;

function Booking(x: Loaded) {
  const { booking: b, item, who, now, address, id } = x;
  const payer = who === "payer" || who === "both";
  const seller = who === "seller" || who === "both";
  const paid = shares(b);
  const disputed = b.status === STATUS.Disputed;
  const words = statusWords(b, who, now);
  // Here, not in the payer's panel: that one comes and goes with the wallet.
  const asked = useSellerAgent(id, shouldAsk(b, who, now), x.refresh);

  // A booking opened by one of its two people is kept in their list.
  useEffect(() => {
    if (who === "other" || b.status === STATUS.None || item === "Booking" || getBooking(id)) return;
    const { seller: to, amount, serviceTime, acceptDeadline, complaintWindow, termsHash } = b;
    saveBooking({ id, item, seller: to, amount, serviceTime, acceptDeadline, complaintWindow, termsHash, createdAt: Date.now() });
  }, [id, item, who, b]);

  return (
    <Screen className="split">
      <Bar title="Booking" back="/bookings" here="bookings" />
      <main>
        <section className="split-lead">
          {disputed
            ? <><h1>In dispute<Dot /></h1><Art src={scales} className="bk-art" first sizes="(min-width: 56rem) min(37vw, 22rem), min(76vw, 22rem)" /></>
            : <div className="bk-head"><h1>Booking detail<Dot /></h1><Art src={lock} first sizes="(min-width: 56rem) 12rem, clamp(5.5rem, 28vw, 9rem)" /></div>}
          <p className={disputed ? "sr" : "bk-pill"} role="status"><span key={words}>{words}</span></p>
          <div>
            <p className="bk-amount">{usdc(b.amount)} USDC</p>
            <p className="bk-under">{item}, {when(b.serviceTime)}. {paid ? "No longer held." : b.status === STATUS.None ? "Test USDC, not held yet." : "Held by the contract."}</p>
          </div>
        </section>
        <section className="split-body">
          {b.status === STATUS.None ? <Unheld {...x} />
            : disputed ? <Dispute {...x} />
            : paid ? <Paid {...x} />
            : <>
              <Track steps={steps(x)} />
              {b.status === STATUS.Offered && <>
                {payer && <Waiting {...x} asked={asked} />}
                {seller && <Offer {...x} />}
              </>}
              {b.status === STATUS.Accepted && <Accepted {...x} />}
              {who === "other" && !(b.status === STATUS.Accepted && now > reportUntil(b)) && <Bystander address={address} />}
            </>}
        </section>
      </main>
    </Screen>
  );
}

function steps({ booking: b, now }: Loaded): Step[] {
  const accepted = b.status === STATUS.Accepted;
  const missed = !accepted && now > b.acceptDeadline;
  const started = accepted && now >= b.serviceTime;
  const over = accepted && now > reportUntil(b);
  return [
    { title: "Offered", note: "The money is on hold", state: "done" },
    { title: "Accepted", state: accepted ? "done" : missed ? "stopped" : "now",
      note: accepted ? "The seller said yes" : missed ? "The seller did not answer in time" : `The seller has until ${when(b.acceptDeadline)}` },
    { title: "Start time", note: when(b.serviceTime), state: started ? "done" : accepted ? "now" : "next" },
    { title: `${span(b.complaintWindow)} review`, state: over ? "done" : started ? "now" : "next",
      note: over ? "Reporting is closed" : `Report a problem until ${when(reportUntil(b))}` },
  ];
}

function Bystander({ address }: { address?: Loaded["address"] }) {
  const wallet = useWallet("booking");
  if (address) return <Note>This wallet, {shortAddress(address)}, is not the payer or the seller of this booking.</Note>;
  return <>
    <Note>Is this your booking? Connect the payer&apos;s or the seller&apos;s wallet.</Note>
    <Gate wallet={wallet}>{null}</Gate>
  </>;
}

/** Stored here and not on chain: read the terms, allow the USDC, hold it. */
function Unheld({ id, booking: b, item, now, refresh }: Loaded) {
  const stored = useStoredBookings().find((s) => s.id === id);
  if (!actions(b, "other", now).hold) {
    const listing = itemIdOf(item);
    return <Stopped title="The time to accept has passed" action={<Link className="btn ink" href={listing ? `/bookings/new?item=${listing}` : "/bookings"}>Start again</Link>}>This booking cannot be held any more. Make a new one.</Stopped>;
  }
  return <>
    <Rows rows={[
      ["wallet", "Seller", shortAddress(b.seller)],
      ["clock", "Seller accepts by", when(b.acceptDeadline)],
      ["alert", `${span(b.complaintWindow)} review until`, when(reportUntil(b))],
    ]} />
    <Terms id={id} termsHash={b.termsHash} />
    <Note icon="clock">The contract holds the money, not us. It goes to the seller when you release it, or after the review time.</Note>
    {stored && <Hold stored={stored} refresh={refresh} />}
  </>;
}

function Hold({ stored, refresh }: { stored: StoredBooking; refresh: Loaded["refresh"] }) {
  const wallet = useWallet("booking");
  const { address, rightChain } = wallet;
  const client = usePublicClient({ chainId: BOOKING_CHAIN_ID });
  const allowance = useReadContract({ address: BOOKING_USDC_ADDRESS, abi: USDC_ABI, functionName: "allowance", args: address && [address, BOOKING_ADDRESS], chainId: BOOKING_CHAIN_ID, query: { enabled: !!address && rightChain } });
  // On chain the booking is still unknown here, so the status never changes until it is held.
  const approve = useSend("allow", refresh);
  const hold = useSend("hold", refresh);
  // What was read after the approval: the next read may come from a node that is behind.
  const [approved, setApproved] = useState<{ payer: string; amount: bigint }>();
  const [seeing, setSeeing] = useState(false);
  const [unseen, setUnseen] = useState(false);
  const working = useRef(false);
  const { amount } = stored;
  const price = `${usdc(amount)} USDC`;
  const allowed = (allowance.data !== undefined && allowance.data >= amount) || (!!approved && approved.payer === address && approved.amount >= amount);

  const allow = async () => {
    if (!client || !address || working.current) return;
    working.current = true;
    setUnseen(false);
    try {
      const outcome = await approve.run(approveCall(amount), { settles: false });
      if (outcome?.kind !== "done") return void allowance.refetch();
      setSeeing(true);
      for (const until = Date.now() + ALLOWANCE_WAIT_MS; ; await sleep(2_000)) {
        const seen = await client.readContract({ address: BOOKING_USDC_ADDRESS, abi: USDC_ABI, functionName: "allowance", args: [address, BOOKING_ADDRESS] }).catch(() => 0n);
        if (seen >= amount) { setApproved({ payer: address, amount: seen }); break; }
        if (Date.now() >= until) { setUnseen(true); break; }
      }
      await allowance.refetch();
    } finally {
      setSeeing(false);
      working.current = false;
    }
  };

  const short = wallet.usdc !== undefined && wallet.usdc < amount;
  return (
    <Gate wallet={wallet}>
      {short && !hold.busy ? <Stopped title={`You need ${usdc(amount - wallet.usdc!)} more test USDC`} action={<><MoveLink to="arbitrum" short={amount - wallet.usdc!} /><Link className="btn ink" href="/top-up#bookings">Get test USDC</Link><button type="button" className="btn line" onClick={() => wallet.refresh()}>Check again</button></>}>Nothing was sent for this booking.</Stopped>
        : allowance.isError && !allowed ? <Stopped title="Could not read your wallet" action={<button type="button" className="btn ink" onClick={() => allowance.refetch()}>Check again</button>}>Check your connection.</Stopped>
        : seeing || (allowance.data === undefined && !allowed) ? <button type="button" className="btn go wide" disabled aria-busy>{seeing ? "Checking the approval" : "Checking your wallet"} <span className="spin" aria-hidden /></button>
        : !allowed ? <>
          <SendButton send={approve} onClick={allow}>Allow {price} <Icon name="go" /></SendButton>
          {!approve.busy && <p className="bk-under">{unseen ? "The approval is not visible yet. Wait a moment, then tap again." : "Two steps: first allow the USDC, then hold it."}</p>}
        </>
        : <>
          <SendButton send={hold} onClick={() => hold.run(offerCall(stored), { allowanceWaitMs: 10_000 })}>Hold {price} <Icon name="go" /></SendButton>
          {hold.outcome?.kind === "unknown" && <p className="bk-under">Trying again is safe: the contract takes only one payment for a booking.</p>}
        </>}
    </Gate>
  );
}

/** Offered, as the payer sees it. */
function Waiting({ id, booking: b, who, now, refresh, asked }: Loaded & { asked: Asked }) {
  const wallet = useWallet("booking");
  const send = useSend(String(b.status), refresh);
  const price = `${usdc(b.amount)} USDC`;
  if (actions(b, who, now).cancel) return <>
    <Stopped title="The seller did not answer">You can take your money back now.</Stopped>
    <Gate wallet={wallet}><SendButton send={send} onClick={() => send.run(cancelCall(id))}>Cancel and get {price} back</SendButton></Gate>
  </>;
  return <>
    <SellerAgent asked={asked} deadline={b.acceptDeadline} />
    {!(typeof asked === "object" && asked.decision === "refused") && <Note icon="clock">Waiting for the seller. Accept by {when(b.acceptDeadline)}. After that you can take your money back.</Note>}
    <Copy text={`${window.location.origin}/bookings/${id}`} label="Copy the link for the seller" className="btn ink wide" />
  </>;
}

function Offer({ id, booking: b, item, who, now, refresh }: Loaded) {
  const wallet = useWallet("booking");
  const send = useSend(String(b.status), refresh);
  if (!actions(b, who, now).accept) return <Note icon="clock">The time to accept has passed. The payer can take the money back.</Note>;
  return <>
    <Note icon="clock">You are offered {usdc(b.amount)} USDC for {item} on {when(b.serviceTime)}. Accept by {when(b.acceptDeadline)}.</Note>
    <Terms id={id} termsHash={b.termsHash} />
    <Gate wallet={wallet}><SendButton send={send} onClick={() => send.run(acceptCall(id))}>Accept this booking <Icon name="go" /></SendButton></Gate>
  </>;
}

function Accepted({ id, booking: b, who, now, refresh }: Loaded) {
  const wallet = useWallet("booking");
  const send = useSend(String(b.status), refresh);
  const [asking, setAsking] = useState(false);
  const can = actions(b, who, now);
  const payer = who === "payer" || who === "both";
  const over = now > reportUntil(b);
  return <>
    {over ? <Note>The review time is over, so a problem can no longer be reported. Anyone can now release the payment to the seller.</Note>
      : !payer && <Note icon="clock">The payer can release the payment at any time. After {when(reportUntil(b))} anyone can.</Note>}
    {can.release && <Gate wallet={wallet}><SendButton send={send} onClick={() => setAsking(true)}>Release payment <Icon name="go" /></SendButton></Gate>}
    {can.report && !send.busy && <Link className="btn ink wide" href={`/bookings/${id}/dispute`}>Report a problem</Link>}
    {b.seller.toLowerCase() === DEMO_SELLER.toLowerCase() && <SellerChecks id={id} />}
    <WalletSheet open={asking && can.release} title={`Release ${usdc(b.amount)} USDC?`} confirm="Release payment" decline="Not now"
      onConfirm={() => { setAsking(false); void send.run(releaseCall(id)); }} onDecline={() => setAsking(false)}>
      <p>This pays the seller and cannot be undone.{payer && !over && " You will not be able to report a problem afterwards."} Your wallet asks next.</p>
    </WalletSheet>
  </>;
}

function Dispute(x: Loaded) {
  const { id, booking: b, who } = x;
  const evidence = useEvidence(b.disputeId, b.payer);
  const payer = who === "payer" || who === "both";
  return <>
    {payer && <Evidence id={id} disputeId={b.disputeId} evidence={evidence} />}
    <Track steps={[
      { title: "Filed", note: `Dispute number ${b.disputeId}`, state: "done" },
      { title: "Evidence", state: evidence.sent ? "done" : "now",
        note: evidence.sent ? "The payer's words were sent" : evidence.sent === false ? "The payer has not sent their words yet" : "Could not tell yet whether it was sent" },
      { title: "Ruling pending", note: "A Kleros court reads the evidence and decides. This page updates by itself.", state: evidence.sent ? "now" : "next" },
    ]} />
    {who === "other" && <Bystander address={x.address} />}
  </>;
}

function Paid({ id, booking: b, who }: Loaded) {
  const paid = shares(b)!;
  const payer = who === "payer" || who === "both";
  const seller = who === "seller" || who === "both";
  const got = (mine: boolean, name: string, amount: bigint) => `${mine ? "You" : `The ${name}`} received ${usdc(amount)} USDC.`;
  return (
    <div className="after">
      <p>{[paid.seller > 0n && got(seller, "seller", paid.seller), paid.payer > 0n && got(payer, "payer", paid.payer)].filter(Boolean).join(" ")}</p>
      {b.status === STATUS.Ruled && <Link className="btn line wide" href={`/bookings/${id}/ruling`}>See the ruling <Icon name="out" /></Link>}
      <Link className="btn go wide" href="/bookings" transitionTypes={["back"]}>Done</Link>
    </div>
  );
}
