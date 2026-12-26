"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { matrix, Qr } from "@/components/qr";
import { baht, MAX_SATANG, parseBaht } from "@/lib/money";
import { SCENARIOS, testPayload, type Scenario } from "@/lib/qr";
import { useStore } from "@/lib/store";

function savePng(text: string) {
  const { n, dark } = matrix(text), z = 16, q = 4;
  const c = document.createElement("canvas");
  c.width = c.height = (n + q * 2) * z;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#021b1a";
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (dark(r, k)) g.fillRect((k + q) * z, (r + q) * z, z, z);
  const a = document.createElement("a");
  a.download = "test-qr.png"; a.href = c.toDataURL("image/png"); a.click();
}

export default function TestQr() {
  const { read } = useStore();
  const router = useRouter();
  const [amount, setAmount] = useState("150");
  const [scenario, setScenario] = useState<Scenario>("ok");
  const satang = parseBaht(amount);
  const over = satang !== null && satang > MAX_SATANG;
  const text = satang && !over ? testPayload(satang, scenario) : null;
  return (
    <main className="maker">
      <section className="maker-form">
        <Link className="back" href="/">Back to scanner</Link>
        <h1>Make a test QR</h1>
        <label className="big-field">
          <span>Amount in baht</span>
          <input inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={over || undefined} aria-describedby="limit" />
        </label>
        <p id="limit" className={over ? "limit over" : "limit"}>{over ? `Too high. Demo payments stop at ${baht(MAX_SATANG, true)} THB.` : `Up to ${baht(MAX_SATANG, true)} THB in the demo.`}</p>
        <label className="field">
          <span>What should happen</span>
          <select value={scenario} onChange={(e) => setScenario(e.target.value as Scenario)}>
            {Object.entries(SCENARIOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </section>
      <section className="stand">
        <div className="stand-card">
          {text ? <Qr text={text} label={`Test QR for ${baht(satang!)} baht`} /> : <p className="stand-empty">Enter an amount and the QR appears here.</p>}
          <p className="stand-word">Test only</p>
        </div>
        <div className="pair">
          <button className="btn go" disabled={!text} onClick={() => { if (text && read(text) === "ok") router.push("/pay"); }}>Pay this QR</button>
          <button className="btn line" disabled={!text} onClick={() => text && savePng(text)}>Save picture</button>
        </div>
      </section>
    </main>
  );
}
