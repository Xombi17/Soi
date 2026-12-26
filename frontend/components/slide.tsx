"use client";
import { useRef, useState, type PointerEvent } from "react";

/** Drag to the end to commit. A stray tap does nothing; keyboard and screen readers activate it as a button. */
export function SlideToPay({ label, onDone }: { label: string; onDone: () => void }) {
  const track = useRef<HTMLButtonElement>(null);
  const start = useRef<number | null>(null);
  const [x, setX] = useState(0);
  const [hint, setHint] = useState(false);
  const max = () => (track.current ? track.current.clientWidth - track.current.clientHeight : 1);

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    const left = e.currentTarget.getBoundingClientRect().left;
    if (e.clientX - left > e.currentTarget.clientHeight * 1.4) return setHint(true);
    start.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (start.current !== null) setX(Math.min(max(), Math.max(0, e.clientX - start.current)));
  };
  const up = () => {
    if (start.current === null) return;
    start.current = null;
    if (x > max() * 0.85) return onDone();
    setHint(x < 8);
    setX(0);
  };
  return (
    <button
      ref={track} type="button" className="slide" data-hint={hint || undefined}
      style={{ "--x": `${x}px` } as React.CSSProperties}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { start.current = null; setX(0); }}
      onClick={(e) => { if (e.detail === 0) onDone(); }} onAnimationEnd={() => setHint(false)}
    >
      <span className="slide-fill" aria-hidden />
      <span className="slide-label"><span aria-hidden>Slide to pay </span><span className="sr">Pay </span>{label}</span>
      <span className="slide-knob" aria-hidden>
        <svg viewBox="0 0 24 24"><path d="M7 5l7 7-7 7M13 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.5" /></svg>
      </span>
    </button>
  );
}
