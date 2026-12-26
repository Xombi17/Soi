"use client";
import { useMemo, type PointerEvent } from "react";
import { calm } from "@/components/motion";
import { matrix } from "@/components/qr";
import { shape, spread, type Target } from "@/lib/pixels";

/** A made-up code, so no bank name or logo can ever appear. */
const CODE = matrix("Soi demo");
const SQUARES: Target[] = [];
// Column by column, the order the targets are sorted in too, so squares travel without crossing much.
for (let x = 0; x < CODE.n; x++) for (let y = 0; y < CODE.n; y++) if (CODE.dark(y, x)) SQUARES.push({ x, y, w: 1, h: 1 });

const far = SQUARES.map((s) => Math.hypot(s.x + 0.5 - CODE.n / 2, s.y + 0.5 - CODE.n / 2));
const DELAY = far.map((d) => Math.round((d / Math.max(...far)) * 260));

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Centres a shape in the 100 by 100 box, `room` units across at its widest. */
function fit(targets: Target[], width: number, height: number, room: number) {
  const k = room / Math.max(width, height);
  return targets.map((t) => `translate(${round(50 + (t.x - width / 2) * k)}px, ${round(50 + (t.y - height / 2) * k)}px) scale(${round(t.w * k)}, ${round(t.h * k)})`);
}

const QR = fit(SQUARES, CODE.n, CODE.n, 80);

function pixels(text: string) {
  const { cells, width, height } = shape(text);
  const targets = spread(cells, SQUARES.length).sort((a, b) => a.x + a.w / 2 - (b.x + b.w / 2) || a.y - b.y);
  return fit(targets, width, height, 100);
}

function hop(e: PointerEvent<SVGSVGElement>) {
  if (e.target instanceof SVGRectElement && !calm()) e.target.animate([{ translate: "0 0" }, { translate: "0 -3.5px" }, { translate: "0 0" }], { duration: 420, easing: "ease-out" });
}

/** The same squares are the shop's code, then the price, then a tick. */
export function ModeMorph({ step, price }: { step: number; price: string }) {
  const amount = useMemo(() => pixels(price), [price]);
  const tick = useMemo(() => pixels("tick"), []);
  const places = [QR, amount, tick][step];
  return (
    <div className="morph" data-step={step} aria-hidden>
      <svg viewBox="0 0 100 100" onPointerOver={hop}>
        {places.map((transform, i) => <rect key={i} width="1.04" height="1.04" style={{ transform, transitionDelay: `${DELAY[i]}ms` }} />)}
      </svg>
      <i className="finder-corners" />
      <i className="morph-sweep" />
    </div>
  );
}
