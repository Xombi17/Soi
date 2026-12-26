import { useEffect, useState, type CSSProperties } from "react";
import { useScene } from "@/components/bits-use";
import { calm } from "@/components/motion";

const FULL = 120;
const TICKS = Array.from({ length: 60 }, (_, i) => i);

export function Hold() {
  const [left, setLeft] = useState(FULL);
  const [run, setRun] = useState(0);
  const [ref, live] = useScene(1100, () => setRun((n) => n + 1), () => { setRun(0); setLeft(FULL); });

  useEffect(() => {
    if (!live || calm()) return;
    const tick = setInterval(() => setLeft((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(tick);
  }, [live, run]);

  const time = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  const renew = () => { setLeft(FULL); setRun((n) => n + 1); };

  return (
    <article ref={ref} data-bit="hold" data-live={live || undefined}>
      <svg key={run} className="bit-dial" data-run={run > 0 || undefined} viewBox="-50 -50 100 100" aria-hidden>
        {TICKS.map((i) => <line key={i} y1={i % 5 ? -43 : -39} y2="-48" transform={`rotate(${i * 6})`} data-gone={i < 60 - Math.ceil(left / 2) || undefined} style={{ "--d": `${i * 12}ms` } as CSSProperties} />)}
      </svg>
      <div className="bit-pic">
        <button type="button" className="bit-clock" aria-label="Sample price, held for two minutes. Get a new price" onClick={renew}>
          {/* Keyed by its value, so only a digit that changes rolls in. */}
          <span className="bit-time" data-run={left < FULL || undefined} aria-hidden>{[...time].map((d, i) => <span key={`${i}${d}`}>{d}</span>)}</span>
          <span className="bit-chip" aria-hidden>{left ? "New price" : "Time is up. New price"} ↻</span>
        </button>
      </div>
      <h3>A price that waits</h3><p>The rate is held for two minutes while you decide.</p>
    </article>
  );
}
