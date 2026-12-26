import { useEffect, useRef, useState, type RefObject } from "react";
import { useScene } from "@/components/bits-use";
import { calm } from "@/components/motion";
import { matrix } from "@/components/qr";

const CELL = 20;
const REACH = 90;
const LIT = ["#ff692c", "#bc79ff", "#ffffff"];
const code = matrix("Soi demo");
const SIZE = code.n + 4;
const MODULES = Array.from({ length: code.n * code.n }, (_, i) => [i % code.n, Math.floor(i / code.n)])
  .filter(([c, r]) => code.dark(r, c))
  .map(([c, r]) => ({ x: c + 2, y: r + 2, wait: Math.round(Math.hypot(c - code.n / 2, r - code.n / 2) * 45) }));

/** A field of code squares. The pointer lights it, and so does every scan, as a ring spreading from the QR. Frames run only while something is lit. */
function useField(run: number, box: RefObject<HTMLElement | null>, canvas: RefObject<HTMLCanvasElement | null>) {
  const ring = useRef<() => void>(undefined);
  useEffect(() => { if (run && !calm()) ring.current?.(); }, [run]);
  useEffect(() => {
    const el = box.current, cv = canvas.current, pen = cv?.getContext("2d");
    if (!el || !cv || !pen) return;
    let w = 0, h = 0, cols = 0, words = 0, frame = 0;
    let heat = new Float32Array(0);
    let at: { x: number; y: number } | null = null;
    let from: { x: number; y: number; start: number } | null = null;
    const draw = () => {
      frame = 0;
      const far = from ? (performance.now() - from.start) * 0.75 : 0;
      if (from && far > w + h) from = null;
      pen.clearRect(0, 0, w, h);
      let hot = from !== null;
      for (let i = 0; i < heat.length; i++) {
        const c = i % cols, r = (i - c) / cols, x = c * CELL, y = r * CELL;
        // A fixed scramble, so the field looks like a code and is the same every time.
        const seed = (c * 73 + r * 151 + c * r * 17) % 97;
        if (at) heat[i] = Math.max(heat[i], 1 - Math.hypot(x + 7 - at.x, y + 7 - at.y) / REACH);
        if (from && Math.abs(Math.hypot(x + 7 - from.x, y + 7 - from.y) - far) < 26) heat[i] = 1;
        const k = heat[i];
        if (seed < 45) { pen.globalAlpha = 0.09; pen.fillStyle = "#fff"; pen.fillRect(x, y, 14, 14); }
        if (k > 0.02) {
          // Dimmer behind the words, so they stay readable.
          pen.globalAlpha = k * (y > words ? 0.18 : 0.95);
          pen.fillStyle = LIT[seed % 3];
          pen.fillRect(x, y, 14, 14);
          hot = true;
        }
        heat[i] = k * 0.9;
      }
      at = null;
      if (hot) frame = requestAnimationFrame(draw);
    };
    const size = () => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      w = el.clientWidth; h = el.clientHeight;
      cv.width = w * dpr; cv.height = h * dpr;
      pen.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(w / CELL);
      heat = new Float32Array(cols * Math.ceil(h / CELL));
      words = (el.querySelector<HTMLElement>(".bit-words")?.offsetTop ?? h) - CELL;
      draw();
    };
    const move = (e: PointerEvent) => {
      if (calm()) return;
      const rect = el.getBoundingClientRect();
      at = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      frame ||= requestAnimationFrame(draw);
    };
    ring.current = () => {
      const qr = el.querySelector(".bit-card")!.getBoundingClientRect(), rect = el.getBoundingClientRect();
      // Starts as the line crosses the middle of the code.
      from = { x: qr.left + qr.width / 2 - rect.left, y: qr.top + qr.height / 2 - rect.top, start: performance.now() + 150 };
      frame ||= requestAnimationFrame(draw);
    };
    const resized = new ResizeObserver(size);
    resized.observe(el);
    el.addEventListener("pointermove", move, { passive: true });
    el.addEventListener("pointerdown", move, { passive: true });
    return () => { resized.disconnect(); cancelAnimationFrame(frame); el.removeEventListener("pointermove", move); el.removeEventListener("pointerdown", move); };
  }, [box, canvas]);
}

export function Scan() {
  const [run, setRun] = useState(0);
  const [on, setOn] = useState(false);
  const reset = useRef<ReturnType<typeof setTimeout>>(undefined);
  const canvas = useRef<HTMLCanvasElement>(null);
  const play = () => {
    setRun((n) => n + 1);
    setOn(true);
    clearTimeout(reset.current);
    reset.current = setTimeout(() => setOn(false), 2500);
  };
  const [ref, live] = useScene(200, play);
  useEffect(() => () => clearTimeout(reset.current), []);
  useField(run, ref, canvas);

  return (
    <article ref={ref} data-bit="scan" data-live={live || undefined}>
      <canvas ref={canvas} className="bit-field" aria-hidden />
      <div className="bit-words"><h3>The QR already on the counter</h3><p>Thai shops print one PromptPay code and everybody pays it. Soi reads the same code.</p></div>
      <button type="button" className="bit-qr" data-on={on || undefined} aria-label="Play a sample scan of this QR code" onClick={play} onPointerEnter={(e) => { if (e.pointerType === "mouse" && !on) play(); }}>
        <span key={run} className="bit-card" data-run={run > 0 || undefined} aria-hidden>
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} shapeRendering="crispEdges">
            {MODULES.map((m) => <rect key={`${m.x}.${m.y}`} x={m.x} y={m.y} width="1" height="1" style={{ animationDelay: `${m.wait}ms` }} />)}
          </svg>
          <i className="finder-corners" />
          <i className="scan-line" />
        </span>
        <span className="bit-ticket" aria-hidden><small>Sample</small>฿60.00</span>
        <span className="bit-hint" aria-hidden>Tap to scan</span>
      </button>
    </article>
  );
}
