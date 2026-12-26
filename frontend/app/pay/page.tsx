"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Pillar } from "@/components/light";
import { SlideToPay } from "@/components/slide";
import { REFUND_WAIT_MS } from "@/lib/config";
import { baht, usdc } from "@/lib/money";
import { useStore } from "@/lib/store";

type Phase = "review" | "wallet" | "approved" | "received" | "payout" | "done" | "failed" | "refunded";
const STEPS: { phase: Phase; label: string }[] = [
  { phase: "approved", label: "Approved in your wallet" },
  { phase: "received", label: "USDC received" },
  { phase: "payout", label: "Paying the shop (simulated)" },
];
/** How many steps have been reached in each phase. */
const REACHED: Record<Phase, number> = { review: 0, wallet: 0, approved: 1, received: 2, payout: 3, done: 3, failed: 3, refunded: 0 };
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
  const { order, wallet, connect, requote, clearProblem, markPaid, spend, deposit } = useStore();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("review");
  const [declined, setDeclined] = useState(false);
  const [refundAt, setRefundAt] = useState(0);
  const sheet = useRef<HTMLDialogElement>(null);
  const now = useNow(phase === "review" || phase === "wallet" || phase === "failed");

  useEffect(() => { if (!order) router.replace("/"); }, [order, router]);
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
  if (!order) return <main className="pay" />;

  const amount = baht(order.satang, true);
  const price = `${usdc(order.usdcMicro)} USDC`;
  const s = order.scenario;
  const have = s === "usdc" ? 1_200_000n : wallet.usdcMicro;
  const left = refundAt - now;
  const moving = phase in NEXT;

  // One blocking problem at a time, in the order the person can fix them.
  const problem =
    expired ? { t: "This price has run out", d: "Nothing was sent. Get a new price to continue.", a: <button className="btn ink" onClick={() => { requote(); setDeclined(false); }}>Get a new price</button> }
    : !wallet.connected ? null
    : s === "network" ? { t: "Your wallet is on Base", d: "This payment uses Optimism. Nothing was sent.", a: <button className="btn ink" onClick={clearProblem}>Switch to Optimism</button> }
    : have < order.usdcMicro ? { t: `You need ${usdc(order.usdcMicro - have)} more USDC`, d: `You have ${usdc(have)}. Nothing was sent.`, a: <Link className="btn ink" href="/top-up">Top up</Link> }
    : s === "eth" || !wallet.hasGas ? { t: "You need a little ETH", d: "Optimism's network fee is paid in ETH, not USDC. Nothing was sent.", a: <Link className="btn ink" href="/top-up#gas">Get ETH</Link> }
    : declined ? { t: "You declined in your wallet", d: "Nothing was sent. You can try again while the price holds.", a: <button className="btn ink" onClick={() => setDeclined(false)}>Try again</button> }
    : null;

  const approve = () => { spend(order.usdcMicro); setPhase("approved"); };
  const title = { review: "You pay", wallet: "You pay", approved: "Paying", received: "Paying", payout: "Paying", done: "Demo complete", failed: "Payout stopped", refunded: "Refunded" }[phase];

  return (
    <main className="pay" data-phase={phase}>
      <div className="pay-top">
        {phase === "review" || phase === "wallet" ? <Link className="back" href="/">Cancel</Link> : <span />}
        {(phase === "review" || phase === "wallet") && <span className="held" role="timer">{expired ? "Price ran out" : <>Price held <b>{clock(order.expiresAt - now)}</b></>}</span>}
      </div>
      <section className="amount" style={{ "--n": amount.length + 1 } as CSSProperties}>
        <p>{title}</p>
        <h1><span className="sr">{baht(order.satang)} Thai baht</span><span aria-hidden>฿{amount}</span></h1>
        <p className="amount-usdc">{price}</p>
      </section>

      {phase === "review" || phase === "wallet" ? (
        <section className="review">
          <dl className="rows">
            <div><dt>Rate</dt><dd>1 USDC = 32.40 THB</dd></div>
            <div><dt>Network fee, paid in ETH</dt><dd>about {baht(order.feeSatang)} THB</dd></div>
            <div className="total"><dt>Total</dt><dd>{baht(order.satang + order.feeSatang)} THB</dd></div>
          </dl>
          <p className="compare">A card with a 2.5% foreign fee would add {baht((order.satang * 25n + 999n) / 1000n)} THB.</p>
          <div role="alert">{problem && <div className="stopped"><h2>{problem.t}</h2><p>{problem.d}</p>{problem.a}</div>}</div>
          {!problem && (wallet.connected
            ? <SlideToPay label={price} onDone={() => setPhase("wallet")} />
            : <button className="btn go" onClick={connect}>Connect wallet</button>)}
        </section>
      ) : null}

      {REACHED[phase] > 0 && (
        <ol className="steps">
          {STEPS.map((step, i) => {
            const lit = REACHED[phase] > i, current = moving && REACHED[phase] === i + 1, halt = phase === "failed" && i === 2;
            return (
              <li key={step.phase} data-lit={lit || undefined} aria-current={current ? "step" : undefined}>
                <Pillar h={`${[38, 62, 86][i]}%`} lit={lit} halt={halt} drain={halt ? Math.max(0, Math.min(1, left / REFUND_WAIT_MS)) : 1}>
                  {halt ? "Shop payout failed" : step.label}
                </Pillar>
              </li>
            );
          })}
        </ol>
      )}
      {phase === "failed" && (
        <section className="after">
          <h2>{left > 0 ? "The contract is holding your USDC" : "You can take your money back now"}</h2>
          <p>{left > 0 ? <>The refund opens in <b className="tick">{clock(left)}</b>.</> : "It goes straight to the wallet you paid from."}</p>
          <button className="btn ink" disabled={left > 0} onClick={() => { deposit(order.usdcMicro, false); setPhase("refunded"); }}>Refund {price}</button>
        </section>
      )}
      {phase === "refunded" && (
        <section className="after"><h2>{price} is back in your wallet</h2><p>The shop was never paid. This was a demo.</p><Link className="btn ink" href="/">Scan another QR</Link></section>
      )}
      {phase === "done" && (
        <section className="after"><h2>The shop payout was simulated</h2><p>No money reached a shop.</p><Link className="btn ink" href="/receipt">See test receipt</Link></section>
      )}
      <p className="sr" role="status">{moving ? STEPS[REACHED[phase] - 1].label : phase === "done" ? "Demo payment complete" : ""}</p>

      <dialog ref={sheet} className="sheet" onCancel={(e) => { e.preventDefault(); setDeclined(true); setPhase("review"); }} aria-labelledby="ask">
        <h2 id="ask">Approve {price}?</h2>
        <p>This stands in for your wallet app. It approves a simulated payment of {baht(order.satang)} THB, and nothing leaves your wallet.</p>
        <button className="btn go" onClick={approve}>Approve</button>
        <button className="btn line" onClick={() => { setDeclined(true); setPhase("review"); }}>Decline</button>
      </dialog>
    </main>
  );
}
