import { useState } from "react";
import { useScene } from "@/components/bits-use";

const LOOP = "M18 58C18 20 62 14 86 38C92 76 42 90 18 58Z";

export function Back() {
  const [run, setRun] = useState(0);
  const [ref, live] = useScene(2000, () => setRun((n) => n + 1), () => setRun(0));
  const play = () => setRun((n) => n + 1);

  return (
    <article ref={ref} data-bit="back" data-live={live || undefined}>
      <svg className="bit-road" viewBox="0 0 200 260" preserveAspectRatio="none" aria-hidden>
        <path d="M40 30C110 -10 210 40 170 110S220 250 110 230S-20 190 30 130S-10 60 40 30Z" />
      </svg>
      <div className="bit-pic">
        <button type="button" className="bit-trip" aria-label="Replay: a payment that does not reach the shop comes back to you" onClick={play} onPointerEnter={(e) => { if (e.pointerType === "mouse") play(); }}>
          <span key={run} className="bit-scene" data-run={run > 0 || undefined} aria-hidden>
            <svg viewBox="0 0 144 92">
              <path className="t-road" d={LOOP} />
              <g className="t-shop"><path d="M104 28v18h26V28M101 28l4-12h24l4 12zM113 46V36h8v10" /></g>
              <g className="t-stop"><circle cx="133" cy="13" r="9" /><path d="M133 8v6M133 18v.01" /></g>
            </svg>
            <i className="bit-money" style={{ offsetPath: `path("${LOOP}")` }}>฿</i>
          </span>
          <span className="bit-chip" aria-hidden>Replay ↻</span>
        </button>
      </div>
      <h3>A way back, every time</h3><p>If the shop is not paid, the contract lets you take your money back.</p>
    </article>
  );
}
