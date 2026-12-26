"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import passes from "@/art/passes.webp";
import { Art, Bar, Dot, Icon, Note, Screen, Stopped } from "@/components/soi";
import { toast } from "@/components/toast";
import { parseBaht, usdc } from "@/lib/money";
import { useStore } from "@/lib/store";
import { format } from "@/lib/tokens";

const SOURCES = ["USDC on Base", "USDC on Arbitrum", "USDC on Ethereum", "ETH on Base"];
const GAS = 2_000_000n; // Relay's default top up is about 2 USD
type Phase = "form" | "moving" | "arrived" | "failed";

export default function TopUp() {
  const { wallet, connect, deposit, order, clearProblem, log } = useStore();
  const [amount, setAmount] = useState("10");
  const [source, setSource] = useState(SOURCES[0]);
  const [gas, setGas] = useState(true);
  const [fail, setFail] = useState(false);
  const [phase, setPhase] = useState<Phase>("form");
  const cents = parseBaht(amount);
  const micro = cents ? cents * 10_000n : 0n;
  const arrives = gas ? micro - GAS : micro;
  const valid = arrives > 0n;

  useEffect(() => {
    if (phase !== "moving") return;
    const t = setTimeout(() => {
      if (fail) return setPhase("failed");
      deposit(arrives, gas);
      log({ icon: "plus", title: "Top up", note: `From ${source.split(" on ")[1]}, simulated`, micro: arrives });
      if (order && !order.paidAt && (order.scenario === "usdc" || (order.scenario === "eth" && gas))) clearProblem();
      setPhase("arrived");
    }, 2600);
    return () => clearTimeout(t);
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps -- the form is locked while moving

  return (
    <Screen className="split topup">
      <Bar title="Top up" back="/wallet" here="wallet" />
      <main>
        <section className="split-lead">
          <h1>Top up<Dot /></h1>
          <p>{wallet.connected ? <>You have <b aria-live="polite">{format(wallet.usdcMicro, "USDC")} USDC</b> on Optimism{wallet.hasGas ? ", with ETH for fees." : ", but no ETH for fees."}</> : "Add USDC, or pay shops and local experiences with a token you already hold."}</p>
          <Art src={passes} first sizes="(min-width: 56rem) min(37vw, 24rem), min(76vw, 24rem)" />
        </section>
        <section className="split-body">
          {!wallet.connected ? (
            <><p>Your money stays in your own wallet. We only ask before each payment.</p><button className="btn go wide" onClick={() => { connect(); toast("Wallet connected", "wallet"); }}>Connect wallet</button></>
          ) : phase === "form" ? (
            <form onSubmit={(e) => { e.preventDefault(); if (valid) setPhase("moving"); }}>
              <div className="pair">
                <label className="field"><span>Add, in USD</span><input inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={amount !== "" && !valid} data-valid={valid || undefined} /></label>
                <label className="field"><span>From</span><select value={source} onChange={(e) => setSource(e.target.value)}>{SOURCES.map((x) => <option key={x}>{x}</option>)}</select></label>
              </div>
              <label className="switch" id="gas">
                <span><b>Include ETH for fees</b><small>About 2 USD of this becomes ETH.</small></span>
                <input type="checkbox" role="switch" checked={gas} onChange={(e) => setGas(e.target.checked)} />
              </label>
              <Note icon="network"><span aria-live="polite">{valid ? <>You get about <b>{usdc(arrives)} USDC on Optimism</b>{gas && ", plus the ETH"}.</> : gas ? "Enter more than 2 USD to cover the ETH." : "Enter an amount."}</span></Note>
              <button className="btn go wide" disabled={!valid}>Add {cents ? `${usdc(micro)} USD` : ""} from {source.split(" on ")[1]} <Icon name="go" /></button>
              <details><summary>Why do I need ETH?</summary><p>Optimism charges a small fee for each payment, usually under one baht, and only accepts ETH for it. Topping up USDC alone does not give you any. If you already have ETH on Optimism, switch this off.</p></details>
              <label className="demo-check"><input type="checkbox" checked={fail} onChange={(e) => setFail(e.target.checked)} /> Demo: make this top up fail</label>
            </form>
          ) : phase === "moving" ? (
            <div role="status" className="after"><h2>Moving {usdc(micro)} USD to Optimism</h2><p>This usually takes under a minute. You can keep using the app.</p><progress aria-label="Moving money" /></div>
          ) : phase === "arrived" ? (
            <div role="status" className="after"><h2>{usdc(arrives)} USDC arrived</h2><p>{gas ? "ETH for fees arrived with it." : "Remember that you also need ETH for fees."}</p>
              {order && !order.paidAt ? <Link className="btn go wide" href="/pay" transitionTypes={["back"]}>Back to your payment <Icon name="go" /></Link> : <Link className="btn go wide" href="/wallet" transitionTypes={["back"]}>Back to wallet</Link>}</div>
          ) : (
            <div role="alert"><Stopped title="The top up did not finish" action={<button className="btn ink" onClick={() => { setFail(false); setPhase("form"); }}>Try again</button>}>Your {usdc(micro)} USD is still in your wallet on {source.split(" on ")[1]}. Nothing was moved.</Stopped></div>
          )}
        </section>
      </main>
    </Screen>
  );
}
