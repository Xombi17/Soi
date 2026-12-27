"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Details, when } from "@/components/pay-ui";
import { Bar, Icon, Logo, Screen } from "@/components/soi";
import { baht, usdc } from "@/lib/money";
import { useStore } from "@/lib/store";
import { payLabel } from "@/lib/tokens";

/** Copies the demo reference only, never anything that reads like proof of payment. */
function CopyReference({ reference }: { reference: string }) {
  const [result, setResult] = useState<"Copied" | "Could not copy" | null>(null);
  const reset = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(reset.current), []);
  const copy = async () => {
    clearTimeout(reset.current);
    try { await navigator.clipboard.writeText(reference); setResult("Copied"); }
    catch { setResult("Could not copy"); }
    reset.current = setTimeout(() => setResult(null), 1500);
  };
  return (
    <>
      <button type="button" className="btn line small copy" onClick={copy}><Icon name={result === "Copied" ? "check" : "paste"} />{result ?? "Copy reference"}</button>
      <p className="sr" role="status">{result}</p>
    </>
  );
}

export default function DemoReceipt() {
  const { order } = useStore();
  const router = useRouter();
  const ready = !!order?.paidAt;
  useEffect(() => { if (!ready) router.replace("/wallet", { transitionTypes: ["back"] }); }, [ready, router]);
  if (!order?.paidAt) return <Screen ground="blue"><Bar title="Receipt" back="/wallet" /><main><h1 className="sr">Receipt</h1></main></Screen>;
  return (
    <Screen ground="blue" className="receipt">
      <Bar title="Receipt" back="/wallet" />
      <main>
        <article className="slip">
          <header><Logo /><span className="mono">{order.ref}</span></header>
          <h1 className="slip-amount"><span className="sr">Receipt for </span>฿{baht(order.satang)}</h1>
          <p className="stamp"><b>SIMULATED:</b> no money was sent</p>
          <dl className="slip-rows">
            <div><dt>To</dt><dd>Test café</dd></div>
            <div><dt>Paid with</dt><dd>{payLabel(order.usdcMicro, order.paidWith ?? "tUSD")}</dd></div>
            <div><dt>Time</dt><dd>{when(order.paidAt)}</dd></div>
          </dl>
          <Details>
            <dl className="slip-rows">
              <div><dt>Status</dt><dd>No payout</dd></div>
              <div><dt>In tUSD</dt><dd>{usdc(order.usdcMicro)}</dd></div>
              <div><dt>Rate</dt><dd>1 tUSD = 32.40 THB</dd></div>
              <div><dt>Network</dt><dd>Optimism</dd></div>
              <div><dt>Network fee</dt><dd>about ฿{baht(order.feeSatang)}</dd></div>
            </dl>
          </Details>
          <p className="slip-warn">Do not use this as proof of payment.</p>
        </article>
        <CopyReference reference={order.ref} />
        <Link className="btn paper wide" href="/wallet" transitionTypes={["back"]}>Done</Link>
      </main>
    </Screen>
  );
}
