"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Qr } from "@/components/qr";
import { baht, usdc } from "@/lib/money";
import { useStore } from "@/lib/store";

const NOTE = "SIMULATED: no money was sent";

export default function Receipt() {
  const { order } = useStore();
  const router = useRouter();
  const ready = !!order?.paidAt;
  useEffect(() => { if (!ready) router.replace("/"); }, [ready, router]);
  if (!order?.paidAt) return <main className="receipt" />;
  const time = new Date(order.paidAt).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <main className="receipt">
      <div className="slot">
        <i className="lip" aria-hidden />
        <article className="slip">
          <h1>Test receipt</h1>
          <p className="slip-amount">฿{baht(order.satang)}</p>
          <p className="stamp"><b>SIMULATED:</b> no money was sent</p>
          <dl className="rows">
            <div><dt>Status</dt><dd>Simulated</dd></div>
            <div><dt>In USDC</dt><dd>{usdc(order.usdcMicro)}</dd></div>
            <div><dt>Rate</dt><dd>1 USDC = 32.40 THB</dd></div>
            <div><dt>Network fee</dt><dd>about {baht(order.feeSatang)} THB</dd></div>
            <div><dt>Time</dt><dd>{time}</dd></div>
            <div><dt>Reference</dt><dd>{order.ref}</dd></div>
          </dl>
          <div className="slip-foot"><Qr text={NOTE} label={`QR code that reads: ${NOTE}`} quiet={2} /><p>For demonstration only. This is not proof of payment. Do not show it to a shop.</p></div>
        </article>
      </div>
      <Link className="btn ink" href="/">Done</Link>
    </main>
  );
}
