"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bar, Icon, Logo, Note, Screen } from "@/components/soi";
import { Qr } from "@/components/qr";
import { baht, usdc } from "@/lib/money";
import { useStore } from "@/lib/store";
import { payLabel } from "@/lib/tokens";

const NOTE = "SIMULATED: no money was sent";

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
  const time = new Date(order.paidAt).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <Screen ground="blue" className="receipt">
      <Bar title="Demo receipt" back="/wallet" />
      <main>
        <article className="slip">
          <header><Logo /><span className="mono">{order.ref}</span></header>
          <h1 className="slip-amount"><span className="sr">Demo receipt for </span>฿{baht(order.satang)}</h1>
          <p className="stamp"><b>SIMULATED:</b> no money was sent</p>
          <dl className="slip-rows">
            <div><dt>Shop</dt><dd>Demo café</dd></div>
            <div><dt>Status</dt><dd>Simulated</dd></div>
            <div><dt>In USDC</dt><dd>{usdc(order.usdcMicro)}</dd></div>
            <div><dt>Paid with</dt><dd>{payLabel(order.usdcMicro, order.paidWith ?? "USDC")}</dd></div>
            <div><dt>Rate</dt><dd>1 USDC = 32.40 THB</dd></div>
            <div><dt>Network fee</dt><dd>about ฿{baht(order.feeSatang)}</dd></div>
            <div><dt>Time</dt><dd>{time}</dd></div>
          </dl>
          <div className="slip-foot"><Qr text={NOTE} label={`QR code that reads: ${NOTE}`} quiet={1} /><Note icon="alert"><b>Never show this as proof of payment.</b> It is for demonstration only.</Note></div>
        </article>
        <CopyReference reference={order.ref} />
        <Link className="btn paper wide" href="/wallet" transitionTypes={["back"]}>Done</Link>
      </main>
    </Screen>
  );
}
