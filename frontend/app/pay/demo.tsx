"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Details, PayProgress, PayTo, Amount, when } from "@/components/pay-ui";
import { Bar, Dot, Icon, Rows, Screen, Stopped } from "@/components/soi";
import { toast } from "@/components/toast";
import { TokenPicker } from "@/components/token";
import { REFUND_WAIT_MS } from "@/lib/config";
import { baht, usdc } from "@/lib/money";
import { useStore } from "@/lib/store";
import { canCover, format, payLabel, TOKENS, tokensFor } from "@/lib/tokens";

type Phase = "review" | "wallet" | "approved" | "received" | "payout" | "done" | "failed" | "refunded";
const NEXT: Partial<Record<Phase, [Phase, number]>> = { approved: ["received", 1800], received: ["payout", 1800], payout: ["done", 2400] };
const STATUS: Partial<Record<Phase, string>> = { approved: "Approved", received: "Checking payment", payout: "Processing settlement" };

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

export default function DemoPay() {
  const { order, wallet, balances, payWith, setPayWith, connect, requote, clearProblem, markPaid, spend, deposit, log } = useStore();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("review");
  const [declined, setDeclined] = useState(false);
  const [refundAt, setRefundAt] = useState(0);
  const sheet = useRef<HTMLDialogElement>(null);
  const now = useNow(phase === "review" || phase === "wallet" || phase === "failed");

  useEffect(() => { if (!order) router.replace("/scan", { transitionTypes: ["back"] }); }, [order, router]);
  useEffect(() => {
    const step = NEXT[phase];
    if (!step || !order) return;
    const t = setTimeout(() => {
      if (phase === "payout" && order.scenario === "settle") { setRefundAt(Date.now() + REFUND_WAIT_MS); return setPhase("failed"); }
      if (step[0] === "done") markPaid(payWith);
      setPhase(step[0]);
    }, step[1]);
    return () => clearTimeout(t);
  }, [phase, order, markPaid, payWith]);
  const expired = !!order && now >= order.expiresAt;
  useEffect(() => { if (phase === "wallet" && expired) setPhase("review"); }, [phase, expired]);
  useEffect(() => { if (phase === "wallet") sheet.current?.showModal(); else sheet.current?.close(); }, [phase]);
  if (!order) return <Screen><Bar title="Review payment" back="/scan" here="scan" /><main><h1 className="sr">Review payment</h1></main></Screen>;

  const price = `${usdc(order.usdcMicro)} tUSD`;
  const s = order.scenario;
  const have = s === "usdc" ? 1_200_000n : wallet.usdcMicro;
  const left = refundAt - now;
  const swapped = payWith !== "tUSD";
  const pay = payLabel(order.usdcMicro, payWith);
  const timeLeft = order.expiresAt - now;
  const join = () => { connect(); toast("Wallet connected", "wallet"); };
  const payInUsdc = () => { setPayWith("tUSD"); toast(`Paying with ${TOKENS.tUSD.name}`, "wallet"); };

  // One blocking problem at a time, in the order the person can fix them.
  const problem =
    expired ? { t: "This price has run out", d: "Get a new price to continue.", a: <button className="btn ink" onClick={() => { requote(); setDeclined(false); }}>Get a new price</button> }
    : !wallet.connected ? null
    : s === "network" ? { t: "Your wallet is on Base", d: "This payment uses Optimism.", a: <button className="btn ink" onClick={() => { clearProblem(); toast("Wallet switched to Optimism", "network"); }}>Switch to Optimism</button> }
    : (s === "usdc" || !swapped) && have < order.usdcMicro ? { t: `You need ${usdc(order.usdcMicro - have)} more tUSD`, d: `You have ${format(have, "tUSD")}.`, a: <Link className="btn ink" href="/top-up">Top up</Link> }
    : payWith !== "tUSD" && !canCover(balances[payWith], order.usdcMicro, payWith) ? { t: `You need ${format(tokensFor(order.usdcMicro, payWith) - balances[payWith], payWith, true)} more ${payWith}`, d: `You have ${format(balances[payWith], payWith)} ${payWith}.`, a: <button className="btn ink" onClick={payInUsdc}>Pay with tUSD</button> }
    : s === "eth" || !wallet.hasGas ? { t: "You need a little ETH", d: "The Optimism network fee is paid in ETH.", a: <Link className="btn ink" href="/top-up#gas">Get ETH</Link> }
    : declined ? { t: "You declined in your wallet", d: "You can try again while the price holds.", a: <button className="btn ink" onClick={() => setDeclined(false)}>Try again</button> }
    : null;

  const approve = () => {
    spend(order.usdcMicro, payWith);
    log({ icon: "cup", title: "Café order", note: "Quick Pay", micro: -order.usdcMicro, satang: order.satang, paid: swapped ? pay : undefined });
    setPhase("approved");
  };
  const refund = () => {
    deposit(order.usdcMicro, false);
    log({ icon: "rate", title: "Café order refund", note: "Settlement failed", micro: order.usdcMicro });
    setPhase("refunded");
  };
  const decline = () => { setDeclined(true); setPhase("review"); };
  const dialog = (
    <dialog ref={sheet} className="sheet" onCancel={(e) => { e.preventDefault(); decline(); }} aria-labelledby="ask">
      <h2 id="ask">Approve ฿{baht(order.satang)}</h2>
      <p>{swapped ? `${payWith} converts to ${price}.` : `Review ${price} before approving.`}</p>
      <button className="btn go" onClick={approve}>Approve</button>
      <button className="btn line" onClick={decline}>Decline</button>
    </dialog>
  );

  if (phase === "review" || phase === "wallet") return (
    <Screen className="pay">
      <Bar title="Review payment" back="/scan" here="scan" />
      <main>
        <section className="pay-col">
          <PayTo icon="cup" name="Café order" amount={baht(order.satang)} below={<p className="pay-usdc">{price}</p>} />
          <Details>
            <Rows rows={[
              ["network", "Network", "Optimism"],
              ["rate", "Rate", "1 tUSD = 32.40 THB"],
              ["fee", "Network fee, in ETH", `about ฿${baht(order.feeSatang)}`],
              ["wallet", "Total", `฿${baht(order.satang + order.feeSatang)}`],
              ["clock", "Price held for", <span key="t" className="tick">{expired ? "Run out" : clock(timeLeft)}</span>],
              ["wallet", "Paying from", wallet.connected ? "Connected wallet" : "Not connected"],
              ["qr", "Reference", order.ref],
            ]} />
          </Details>
          <div className="pay-dock">
            {wallet.connected && <TokenPicker usdcMicro={order.usdcMicro} usdcHave={have} />}
            <div role="alert">{problem && <Stopped title={problem.t} action={problem.a}>{problem.d}</Stopped>}</div>
            {!problem && <>
              {!expired && timeLeft < 20_000 && <p className="pay-line pay-low" role="timer">Price runs out in {clock(timeLeft)}</p>}
              {wallet.connected ? <button className="btn go wide" aria-busy={phase === "wallet"} onClick={() => setPhase("wallet")}>Pay ฿{baht(order.satang)} {phase === "wallet" ? <span className="spin" aria-hidden /> : <Icon name="go" />}</button>
                : <button className="btn go wide" onClick={join}>Connect wallet</button>}
            </>}
          </div>
        </section>
      </main>
      {dialog}
    </Screen>
  );

  const stopped = phase === "failed" || phase === "refunded";
  const title = phase === "done" ? "Checkout complete" : phase === "refunded" ? "Refunded" : phase === "failed" ? (left > 0 ? "Settlement stopped" : "Refund ready") : "Processing payment";
  let body: ReactNode;
  if (phase === "done") body = <>
    <Amount value={baht(order.satang)} />
    <p className="pay-status">{title}</p>
    {order.paidAt && <p>{when(order.paidAt)}</p>}
    <p className="mono">{order.ref}</p>
    <div className="pay-actions">
      <Link className="btn paper wide" href="/wallet" transitionTypes={["back"]}>Done</Link>
      <Link className="btn line wide" href="/receipt">See receipt</Link>
    </div>
  </>;
  else if (stopped) body = <>
    <h1>{title}<Dot /></h1>
    <p>
      {phase === "refunded" ? `${price} is back in your wallet.` : left > 0 ? <>Settlement stopped. You can request a refund in <b className="tick">{clock(left)}</b>.</> : "Settlement stopped. Request a refund to return the tUSD to your wallet."}
      {swapped && (phase === "refunded" ? ` The refund came back as tUSD, not ${payWith}.` : ` The refund comes back as tUSD, not ${payWith}.`)}
    </p>
    <div className="pay-actions">
      {phase === "refunded" ? <Link className="btn paper wide" href="/wallet" transitionTypes={["back"]}>Back to wallet</Link>
        : <button className="btn paper wide" disabled={left > 0} onClick={refund}>{left > 0 && <span className="spin" aria-hidden />}Refund {price}</button>}
    </div>
  </>;
  else body = <>
    <h1>{title}</h1>
    <p className="pay-big">฿{baht(order.satang)}</p>
    <p className="pay-status" key={phase}>{STATUS[phase]}</p>
  </>;

  return (
    <Screen ground="blue" className="pay">
      <Bar title="Quick Pay" here="scan" />
      <main>
        <PayProgress ring={phase === "done" ? "done" : stopped ? "stopped" : "working"} view={NEXT[phase] ? "working" : phase} say={STATUS[phase] ?? title}>{body}</PayProgress>
      </main>
      {dialog}
    </Screen>
  );
}
