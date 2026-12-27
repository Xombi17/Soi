"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { matrix, Qr } from "@/components/qr";
import { Bar, Dot, Icon, Screen } from "@/components/soi";
import { toast } from "@/components/toast";
import { saveScanned } from "@/lib/live/scanned";
import { baht, MAX_SATANG, parseBaht } from "@/lib/money";
import { demoPayload } from "@/lib/qr";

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

export function LiveTestQr() {
  const router = useRouter();
  const [amount, setAmount] = useState("20");
  const satang = parseBaht(amount);
  const over = satang !== null && satang > MAX_SATANG;
  const made = satang && !over ? { payload: demoPayload(satang), satang } : null;
  return (
    <Screen className="split maker">
      <Bar title="Test QR" back="/scan" here="scan" />
      <main>
        <section className="split-lead">
          <h1>Make a test&nbsp;QR<Dot /></h1>
          <label className="field big"><span>Amount in baht</span>
            <input inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={over || undefined} data-valid={made ? true : undefined} aria-describedby="limit" />
            <small id="limit" data-over={over || undefined}>{over ? `Too high. Test payments stop at ${baht(MAX_SATANG, true)} THB.` : `Up to ${baht(MAX_SATANG, true)} THB.`}</small>
          </label>
          <p>The code names a made-up shop. You pay it with test tUSD, and no shop is paid.</p>
        </section>
        <section className="split-body">
          <div className="ticket">
            <p className="mono">Test shop</p>
            {made ? <Qr text={made.payload} label={`Test QR for ${baht(made.satang)} baht`} /> : <p className="ticket-empty">Enter an amount and the QR appears here.</p>}
            <p className="ticket-word">Test only</p>
          </div>
          <div className="pair">
            <button className="btn go" disabled={!made} onClick={() => { if (!made) return; saveScanned(made); router.push("/pay"); }}>Pay this QR <Icon name="go" /></button>
            <button className="btn line" disabled={!made} onClick={() => { if (!made) return; savePng(made.payload); toast("Test QR download started", "picture"); }}>Save picture</button>
          </div>
        </section>
      </main>
    </Screen>
  );
}
