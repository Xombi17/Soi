"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { formatEther, parseEther } from "viem";
import { usePublicClient } from "wagmi";
import scales from "@/art/scales.webp";
import { Missing } from "@/components/bookings";
import { ConnectButton, useWallet } from "@/components/live/connect";
import { Art, Bar, Dot, Icon, Note, Rows, Screen, Stopped } from "@/components/soi";
import { toast } from "@/components/toast";
import { EVIDENCE_MAX } from "@/lib/bookings";
import { ApiFailure } from "@/lib/live/api";
import { oneAtATime } from "@/lib/live/booking/action";
import { buildDispute, postEvidence } from "@/lib/live/booking/api";
import type { Call } from "@/lib/live/booking/calls";
import { BOOKING_CHAIN_ID, readBooking, readFee } from "@/lib/live/booking/chain";
import { checkDispute } from "@/lib/live/booking/check";
import { useAction } from "@/lib/live/booking/use-action";
import { actions, STATUS } from "@/lib/live/booking/view";
import { usdc } from "@/lib/money";
import { ActionNote, BookingScreen, reportUntil, when, type Loaded } from "./parts";

// ETH for the two transactions, on top of the court fee.
const GAS_ETH = parseEther("0.0002");

export default function LiveDispute() {
  const { id } = useParams<{ id: string }>();
  return <BookingScreen id={id} title="Report" back={`/bookings/${id}`}>{(x) => <Report {...x} />}</BookingScreen>;
}

/** Kept for this tab, because a phone may drop it while the wallet is open. */
function useDraft(id: string) {
  const key = `ethcm.dispute.${id}`;
  const [text, setText] = useState("");
  useEffect(() => {
    try { setText(sessionStorage.getItem(key) ?? ""); } catch { /* No storage: the text stays on the page. */ }
  }, [key]);
  const write = (next: string) => {
    setText(next);
    try {
      if (next) sessionStorage.setItem(key, next);
      else sessionStorage.removeItem(key);
    } catch { /* As above. */ }
  };
  return [text, write] as const;
}

function Report({ id, booking: b, item, who, now, refresh }: Loaded) {
  const router = useRouter();
  const wallet = useWallet("booking");
  const client = usePublicClient({ chainId: BOOKING_CHAIN_ID });
  const { run, busy, outcome, reset } = useAction();
  const fee = useQuery({ queryKey: ["court-fee"], queryFn: () => readFee(client!), enabled: !!client, retry: 1, networkMode: "always" });
  const [text, setText] = useDraft(id);
  const [review, setReview] = useState(false);
  const [working, setWorking] = useState(false);
  const [filed, setFiled] = useState(false);
  const [unsure, setUnsure] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [gate] = useState(oneAtATime);
  const back = `/bookings/${id}`;

  // While filing, the chain may already say Disputed: the screen stays until we move on.
  if (!working && !filed && !actions(b, who, now).report) {
    if (b.status === STATUS.Accepted && wallet.ready && !wallet.address) return (
      <Screen>
        <Bar title="Report" back={back} here="bookings" />
        <main className="bk-missing">
          <h1>Connect first<Dot /></h1>
          <p>Only the wallet that paid for this booking can report a problem.</p>
          <ConnectButton />
          <Link className="btn line" href={back} transitionTypes={["back"]}>Back to the booking</Link>
        </main>
      </Screen>
    );
    return (
      <Missing title={wallet.ready ? "You cannot report this now" : "Checking your wallet"} href={back} link="Back to the booking">
        {b.status === STATUS.Disputed ? "A dispute is already filed for this booking."
          : b.status !== STATUS.Accepted ? "A problem can be reported only after the seller accepts, while the money is still held."
          : now > reportUntil(b) ? `The time to report ended on ${when(reportUntil(b))}.`
          : wallet.ready ? "Only the payer can report a problem. Connect the wallet that paid." : "One moment."}
      </Missing>
    );
  }

  const file = () => gate(async () => {
    if (!client) return;
    setWorking(true);
    setFailure(undefined);
    reset();
    try {
      let call: Call;
      let step: "server" | "fee" | "check" = "server";
      try {
        const { evidenceUri } = await postEvidence(id, text.trim());
        const { tx } = await buildDispute(id, evidenceUri);
        step = "fee";
        const current = await readFee(client);
        step = "check";
        call = checkDispute(tx, { id, evidenceUri, fee: current });
        if (current !== fee.data) void fee.refetch();
      } catch (error) {
        const why = step === "check" ? "The dispute did not match what we expected."
          : step === "fee" ? "Could not read the court fee."
          : error instanceof ApiFailure && error.code === "OFFLINE" ? "Could not reach the server."
          : error instanceof ApiFailure && error.code === "BUSY" ? "The server is busy. Try again in a minute."
          : "The server would not prepare this dispute.";
        setFailure(`${why} Nothing was filed or paid.`);
        return;
      }
      const result = await run(call);
      if (result?.kind === "unknown") { setUnsure(true); void refresh(); }
      if (result?.kind !== "done") return;
      setFiled(true);
      setText("");
      toast("Dispute filed", "file");
      await refresh();
      router.replace(back, { transitionTypes: ["back"] });
    } finally {
      setWorking(false);
    }
  });

  const recheck = async () => {
    setFailure(undefined);
    const read = await (client && readBooking(client, id).catch(() => undefined));
    if (read?.status === STATUS.Accepted) { setUnsure(false); reset(); }
    else if (read === undefined) setFailure("Could not read the booking. Try again.");
    void refresh();
  };

  if (!review && !working && !filed && !unsure) return (
    <Screen className="split">
      <Bar title="Report" back={back} here="bookings" />
      <main>
        <section className="split-lead">
          <h1>Report a problem<Dot /></h1>
          <p className="bk-lead-line">If the booking was not delivered as described, independent jurors can decide who gets the money.</p>
          <div className="bk-card"><Icon name="file" /><p><b>{item}</b><span>{when(b.serviceTime)}</span></p></div>
        </section>
        <section className="split-body">
          <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) setReview(true); else setText(""); }}>
            <label className="field">
              <span>What happened</span>
              <textarea required maxLength={EVIDENCE_MAX} value={text} onChange={(e) => setText(e.target.value)} data-valid={text.trim() ? true : undefined} placeholder="For example: the class was cancelled and nobody told me." aria-describedby="count" />
              <small id="count">{text.length} / {EVIDENCE_MAX}</small>
            </label>
            <Note>What you write becomes public, for good. Leave out private details.</Note>
            <button className="btn go wide">Review dispute <Icon name="go" /></button>
          </form>
        </section>
      </main>
    </Screen>
  );

  const price = fee.data === undefined ? undefined : `${formatEther(fee.data)} ETH`;
  const idle = !working && !filed && !unsure;
  const recheckWallet = <button className="btn line" onClick={() => { void wallet.refresh(); }}>Check again</button>;
  let waiting: string | undefined;
  let problem: { title: string; body: string; action: ReactNode } | undefined;
  if (!idle) problem = undefined;
  else if (!wallet.ready) waiting = "Checking your wallet";
  else if (!wallet.address) problem = { title: "Connect your wallet", body: "Use the wallet that paid for this booking.", action: <ConnectButton className="btn ink" /> };
  else if (!wallet.rightChain) problem = { title: "Wrong network", body: "This booking is on Arbitrum Sepolia, a test network.", action: <button className="btn ink" onClick={async () => { setFailure(undefined); if (!(await wallet.switchChain())) setFailure("The network did not change. Switch to Arbitrum Sepolia in your wallet."); }}>Switch network</button> };
  else if (fee.data === undefined && fee.isError) problem = { title: "Could not read the court fee", body: "Without it the dispute cannot be filed.", action: <button className="btn ink" onClick={() => { void fee.refetch(); }}>Try again</button> };
  else if (fee.data === undefined) waiting = "Reading the court fee";
  else if (wallet.failed) problem = { title: "Could not read your wallet", body: "Your balance is needed first.", action: recheckWallet };
  else if (wallet.eth === undefined) waiting = "Checking your wallet";
  else if (wallet.eth < fee.data + GAS_ETH) problem = { title: "You need more test ETH", body: `The court fee is ${price}, plus a little for the network.`, action: <><Link className="btn ink" href="/top-up#bookings">Get test ETH</Link>{recheckWallet}</> };

  const label = busy === "wallet" ? "Confirm in your wallet" : busy === "mining" ? "Waiting for the network" : filed ? "Filed" : working ? "Preparing the dispute" : waiting;

  return (
    <Screen className="split">
      <Bar title="Review" back={back} here="bookings" />
      <main>
        <section className="split-lead">
          <Art src={scales} className="bk-art" first sizes="(min-width: 56rem) min(37vw, 22rem), min(76vw, 22rem)" />
          <h1>Review dispute<Dot /></h1>
        </section>
        <section className="split-body">
          <Rows rows={[
            ["file", "Booking", item],
            ["wallet", "Held by the contract", `${usdc(b.amount)} USDC`],
            ["network", "Network", "Arbitrum Sepolia (test)"],
            ["fee", "Court fee", price ?? "…"],
          ]} />
          {!filed && <div className="bk-evidence"><p>{text}</p></div>}
          <Note loud>The court fee is not returned, even if you win.</Note>
          <p className="bk-under">Your wallet asks twice: first to file and pay the fee, then to send your words to the jurors. The second must follow within 15 minutes.</p>
          <p className="bk-under">What you write becomes public, for good.</p>
          <div role="alert">
            {problem && <Stopped title={problem.title} action={problem.action}>{problem.body}</Stopped>}
            {failure && <p className="note" data-loud><Icon name="alert" /><span>{failure}</span></p>}
            {!unsure && !working && (outcome?.kind === "declined" || outcome?.kind === "refused") && <ActionNote outcome={outcome} />}
            {unsure && <Stopped title="It may have been filed" action={<><Link className="btn ink" href={back}>See the booking</Link><button className="btn line" onClick={recheck}>Check again</button></>}>Look at the booking before you do anything else.</Stopped>}
          </div>
          {!unsure && !problem && (
            <button className="btn go wide" disabled={!!label} aria-busy={!!label} onClick={file}>{label ?? "File dispute"} {label ? <span className="spin" aria-hidden /> : <Icon name="go" />}</button>
          )}
          {idle && <button className="btn line wide" onClick={() => { setFailure(undefined); reset(); setReview(false); }}>Edit what you wrote</button>}
        </section>
      </main>
    </Screen>
  );
}
