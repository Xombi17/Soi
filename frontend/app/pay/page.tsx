"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import cup from "@/art/cup.webp";
import hourglass from "@/art/hourglass.webp";
import { Art, Bar, Dot, Icon, Note, Rows, Screen, Stopped, Track, type Step } from "@/components/soi";
import { REFUND_WAIT_MS } from "@/lib/config";
import { baht, usdc } from "@/lib/money";
import { useStore } from "@/lib/store";

type Phase = "review" | "wallet" | "approved" | "received" | "payout" | "done" | "failed" | "refunded";
/** How many of the three steps are finished in each phase. */
const FINISHED: Partial<Record<Phase, number>> = { approved: 1, received: 2, payout: 2, done: 3, failed: 2 };
const NEXT: Partial<Record<Phase, [Phase, number]>> = { approved: ["received", 1800], received: ["payout", 1800], payout: ["done", 2400] };

function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [on]);
  return now;
}
const clock = (ms: number) => { const s = Math.ceil(Math.max(0, ms) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export default function Pay() {
  const { order, wallet, connect, requote, clearProblem, markPaid, spend, deposit, log } = useStore();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("review");
  const [declined, setDeclined] = useState(false);
  const [refundAt, setRefundAt] = useState(0);
  const sheet = useRef<HTMLDialogElement>(null);
  const now = useNow(phase === "review" || phase === "wallet" || phase === "failed");

  useEffect(() => { if (!order) router.replace("/scan"); }, [order, router]);
  useEffect(() => {
    const step = NEXT[phase];
    if (!step || !order) return;
    const t = setTimeout(() => {
      if (phase === "payout" && order.scenario === "settle") { setRefundAt(Date.now() + REFUND_WAIT_MS); return setPhase("failed"); }
      if (step[0] === "done") markPaid();
      setPhase(step[0]);
    }, step[1]);
    return () => clearTimeout(t);
  }, [phase, order, markPaid]);
  const expired = !!order && now >= order.expiresAt;
  useEffect(() => { if (phase === "wallet" && expired) setPhase("review"); }, [phase, expired]);
  useEffect(() => { if (phase === "wallet") sheet.current?.showModal(); else sheet.current?.close(); }, [phase]);
  if (!order) return <Screen><Bar title="Review payment" back="/scan" here="scan" /></Screen>;

  const price = `${usdc(order.usdcMicro)} USDC`;
  const s = order.scenario;
  const have = s === "usdc" ? 1_200_000n : wallet.usdcMicro;
  const left = refundAt - now;

  // One blocking problem at a time, in the order the person can fix them.
  const problem =
    expired ? { t: "This price has run out", d: "Nothing was sent. Get a new price to continue.", a: <button className="btn ink" onClick={() => { requote(); setDeclined(false); }}>Get a new price</button> }
    : !wallet.connected ? null
    : s === "network" ? { t: "Your wallet is on Base", d: "This payment uses Optimism. Nothing was sent.", a: <button className="btn ink" onClick={clearProblem}>Switch to Optimism</button> }
    : have < order.usdcMicro ? { t: `You need ${usdc(order.usdcMicro - have)} more USDC`, d: `You have ${usdc(have)}. Nothing was sent.`, a: <Link className="btn ink" href="/top-up">Top up</Link> }
    : s === "eth" || !wallet.hasGas ? { t: "You need a little ETH", d: "Optimism's network fee is paid in ETH, not USDC. Nothing was sent.", a: <Link className="btn ink" href="/top-up#gas">Get ETH</Link> }
    : declined ? { t: "You declined in your wallet", d: "Nothing was sent. You can try again while the price holds.", a: <button className="btn ink" onClick={() => setDeclined(false)}>Try again</button> }
    : null;

  const approve = () => {
    spend(order.usdcMicro);
    log({ icon: "cup", title: "Demo café", note: "Quick Pay, simulated", micro: -order.usdcMicro, satang: order.satang });
    setPhase("approved");
  };
  const refund = () => {
    deposit(order.usdcMicro, false);
    log({ icon: "rate", title: "Refund from Demo café", note: "Shop payout failed", micro: order.usdcMicro });
    setPhase("refunded");
  };
  const dialog = (
    <dialog ref={sheet} className="sheet" onCancel={(e) => { e.preventDefault(); setDeclined(true); setPhase("review"); }} aria-labelledby="ask">
      <h2 id="ask">Approve {price}?</h2>
      <p>This stands in for your wallet app. It approves a simulated payment of {baht(order.satang)} THB, and nothing leaves your wallet.</p>
      <button className="btn go" onClick={approve}>Approve</button>
      <button className="btn line" onClick={() => { setDeclined(true); setPhase("review"); }}>Decline</button>
    </dialog>
  );

  if (phase === "review" || phase === "wallet") return (
    <Screen className="split pay">
      <Bar title="Review payment" back="/scan" here="scan" />
      <main>
        <section className="split-lead">
          <div className="shop"><i aria-hidden><Icon name="cup" /></i><p><b>Demo café</b><span>From a test QR, not a real shop</span></p></div>
          <div className="price"><h1><span className="sr">{baht(order.satang)} Thai baht</span><span aria-hidden>฿{baht(order.satang)}</span></h1><p>{price}</p><Art src={cup} first /></div>
        </section>
        <section className="split-body">
          <Rows rows={[
            ["network", "Network", "Optimism"],
            ["rate", "Rate", "1 USDC = 32.40 THB"],
            ["fee", "Network fee, in ETH", `about ฿${baht(order.feeSatang)}`],
            ["wallet", "Total", `฿${baht(order.satang + order.feeSatang)}`],
          ]} />
          <p className="compare">A card with a 2.5% foreign fee would add ฿{baht((order.satang * 25n + 999n) / 1000n)}.</p>
          {!expired && <div className="timer" role="timer"><Icon name="clock" /><p>Price held for<b>{clock(order.expiresAt - now)}</b></p></div>}
          <div role="alert">{problem && <Stopped title={problem.t} action={problem.a}>{problem.d}</Stopped>}</div>
          {!problem && <><Note loud>The shop will not be paid.</Note>
            {wallet.connected
              ? <button className="btn go wide" onClick={() => setPhase("wallet")}>Confirm {price} <Icon name="go" /></button>
              : <button className="btn go wide" onClick={connect}>Connect wallet</button>}</>}
        </section>
      </main>
      {dialog}
    </Screen>
  );

  const at = FINISHED[phase] ?? 0;
  const mark = (i: number): Step["state"] => (at > i ? "done" : phase === "failed" ? "stopped" : at === i ? "now" : "next");
  const [title, body]: [string, ReactNode] = {
    approved: ["Processing", null], received: ["Processing", null], payout: ["Processing", null],
    done: ["Demo complete", <><p>The shop payout was simulated. No money reached a shop.</p><Link className="btn paper wide" href="/receipt">See demo receipt <Icon name="go" /></Link></>],
    failed: [left > 0 ? "Payout stopped" : "Refund ready", <>
      <p>{left > 0 ? <>The contract is holding your USDC. You can take it back in <b className="tick">{clock(left)}</b>.</> : "The money goes straight back to the wallet you paid from."}</p>
      <button className="btn paper wide" disabled={left > 0} onClick={refund}>Refund {price}</button></>],
    refunded: ["Refunded", <><p>{price} is back in your wallet. The shop was never paid.</p><Link className="btn paper wide" href="/wallet">Back to wallet</Link></>],
  }[phase as Exclude<Phase, "review" | "wallet">] as [string, ReactNode];

  return (
    <Screen ground="blue" className="split progress">
      <Bar title="Quick Pay" here="scan" />
      <main>
        <section className="split-lead"><h1>{title}<Dot /></h1><Art src={hourglass} /></section>
        <section className="split-body">
          {phase !== "refunded" && <Track steps={[
            { title: "Approved in your wallet", note: price, state: mark(0) },
            { title: "USDC received", note: "Held by the contract", state: mark(1) },
            { title: phase === "failed" ? "Shop payout failed" : "Simulating baht payout", note: `฿${baht(order.satang)}`, state: mark(2) },
          ]} />}
          <div className="after">{body}</div>
        </section>
        <p className="sr" role="status">{title}</p>
      </main>
      {dialog}
    </Screen>
  );
}
