import { useState } from "react";
import { useScene } from "@/components/bits-use";

export function Own() {
  const [ok, setOk] = useState(false);
  const [peek, setPeek] = useState(false);
  const [ref, live] = useScene(1550, () => setPeek(true), () => { setPeek(false); setOk(false); });

  return (
    <article ref={ref} data-bit="own" data-live={live || undefined}>
      <span className="bit-keys" aria-hidden />
      <div className="bit-pic">
        <button type="button" className="bit-wallet" data-peek={peek || undefined} aria-pressed={ok} aria-label="Ask me first: approve a sample payment" onClick={() => { setPeek(false); setOk((v) => !v); }}>
          <svg viewBox="0 0 96 88" aria-hidden>
            <rect className="w-back" x="6" y="28" width="84" height="54" rx="9" />
            <path className="w-lid" d="M38 30V14a6 6 0 016-6h8a6 6 0 016 6v16z" />
            <g className="w-card"><rect x="16" y="33" width="58" height="36" rx="5" /><path d="M24 42h16M24 50h9" /></g>
            <path className="w-front" d="M6 44h84v29a9 9 0 01-9 9H15a9 9 0 01-9-9z" />
            <path className="w-ribs" d="M18 50v26M28 50v26M68 50v26M78 50v26" />
            <path className="w-strap" d="M38 28h20v30a6 6 0 01-6 6h-8a6 6 0 01-6-6z" />
            <circle className="w-snap" cx="48" cy="55" r="4" />
          </svg>
          <span className="bit-ask" aria-hidden>
            <small>Ask me first</small>
            <span className="bit-flip"><b>Approve?</b><b>✓ Approved</b></span>
          </span>
        </button>
      </div>
      <h3>Your wallet stays yours</h3><p>No account and no deposit with us. Soi asks before each payment.</p>
    </article>
  );
}
