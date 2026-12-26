"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Bar, Dot, Icon, Screen } from "@/components/soi";
import { matrix, Qr } from "@/components/qr";
import { baht, MAX_SATANG, parseBaht } from "@/lib/money";
import { SCENARIOS, testPayload, type Scenario } from "@/lib/qr";
import { toast } from "@/components/toast";
import { useStore } from "@/lib/store";

function savePng(text: string) {
  const { n, dark } = matrix(text), z = 16, q = 4;
  const c = document.createElement("canvas");
  c.width = c.height = (n + q * 2) * z;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#171714";
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (dark(r, k)) g.fillRect((k + q) * z, (r + q) * z, z, z);
  const a = document.createElement("a");
  a.download = "test-qr.png"; a.href = c.toDataURL("image/png"); a.click();
}

export default function DemoTestQr() {
  const { read } = useStore();
  const router = useRouter();
  const [amount, setAmount] = useState("150");
  const [scenario, setScenario] = useState<Scenario>("ok");
  const satang = parseBaht(amount);
  const over = satang !== null && satang > MAX_SATANG;
  const text = satang && !over ? testPayload(satang, scenario) : null;
  return (
    <Screen className="split maker">
      <Bar title="Test QR" back="/scan" here="scan" />
      <main>
        <section className="split-lead">
          <h1>Make a test&nbsp;QR<Dot /></h1>
          <label className="field big"><span>Amount in baht</span>
            <input inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={over || undefined} data-valid={text ? true : undefined} aria-describedby="limit" />
            <small id="limit" data-over={over || undefined}>{over ? `Too high. Demo payments stop at ${baht(MAX_SATANG, true)} THB.` : `Up to ${baht(MAX_SATANG, true)} THB in the demo.`}</small>
          </label>
          <label className="field"><span>What should happen</span>
            <select value={scenario} onChange={(e) => setScenario(e.target.value as Scenario)}>
              {Object.entries(SCENARIOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </section>
        <section className="split-body">
          <div className="ticket">
            <p className="mono">Demo café</p>
            {text ? <Qr text={text} label={`Test QR for ${baht(satang!)} baht`} /> : <p className="ticket-empty">Enter an amount and the QR appears here.</p>}
            <p className="ticket-word">Test only</p>
          </div>
          <div className="pair">
            <button className="btn go" disabled={!text} onClick={() => { if (text && read(text) === "ok") router.push("/pay"); }}>Pay this QR <Icon name="go" /></button>
            <button className="btn line" disabled={!text} onClick={() => { if (!text) return; savePng(text); toast("Test QR download started", "picture"); }}>Save picture</button>
          </div>
        </section>
      </main>
    </Screen>
  );
}
