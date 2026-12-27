"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { MapDefs, Marks } from "@/components/map-art";
import { calm } from "@/components/motion";

type Point = readonly [number, number];
/** A point on the map, and where in the window (as fractions) it should come to rest. */
type Spot = { at: Point; screen: Point };

// The landing page, in scrolling order, keyed by `data-place`. `via` walks the streets from the place before.
const TOUR: Record<string, Spot & { via?: Point[] }> = {
  hero: { at: [1285, 180], screen: [0.89, 0.22] },
  local: { via: [[1500, 330], [1500, 750], [1610, 850]], at: [1610, 1000], screen: [0.78, 0.3] },
  nimman: { via: [[1610, 850], [1500, 750], [1100, 750], [800, 750]], at: [800, 940], screen: [0.47, 0.2] },
  suandok: { via: [[800, 1150]], at: [1100, 1150], screen: [0.5, 0.84] },
  thaphae: { via: [[1800, 1150], [1850, 1165]], at: [1900, 1165], screen: [0.4, 0.84] },
  bazaar: { via: [[2000, 1165], [2000, 1330]], at: [2120, 1330], screen: [0.36, 0.62] },
  river: { via: [[2260, 1330], [2260, 1165], [2350, 1165], [2450, 1165]], at: [2450, 800], screen: [0.85, 0.24] },
  southcity: { via: [[2300, 800], [2300, 1600], [1900, 1600]], at: [1560, 1550], screen: [0.72, 0.24] },
  airport: { via: [[1560, 1700], [1100, 1700]], at: [1020, 1900], screen: [0.22, 0.72] },
};

const APP: Record<string, Spot> = {
  "/wallet": { at: [1690, 925], screen: [0.86, 0.86] },
  "/scan": { at: [1955, 1055], screen: [0.14, 0.76] },
  "/test-qr": { at: [2120, 1420], screen: [0.8, 0.86] },
  "/pay": { at: [2110, 1050], screen: [0.12, 0.82] },
  "/receipt": { at: [2450, 1165], screen: [0.18, 0.7] },
  "/bookings": { at: [1285, 140], screen: [0.9, 0.2] },
  "/bookings/new": { at: [800, 940], screen: [0.15, 0.8] },
  "/demo": { at: [1100, 1150], screen: [0.86, 0.3] },
  "/bookings/[id]": { at: [1500, 1150], screen: [0.5, 0.6] },
  "/top-up": { at: [900, 2100], screen: [0.12, 0.82] },
  "/verify": { at: [1850, 1165], screen: [0.86, 0.8] },
};

// The route as one line, and how far along it each place is.
const LINE: Point[] = [];
const FAR: Record<string, number> = {};
let total = 0;
for (const [name, place] of Object.entries(TOUR)) {
  for (const p of [...(place.via ?? []), place.at]) {
    const last = LINE.at(-1);
    if (last) total += Math.hypot(p[0] - last[0], p[1] - last[1]);
    LINE.push(p);
  }
  FAR[name] = total;
}

function along(far: number): Point {
  for (let i = 1; i < LINE.length; i++) {
    const [a, b] = [LINE[i - 1], LINE[i]];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (far <= d) return [a[0] + (b[0] - a[0]) * (far / d), a[1] + (b[1] - a[1]) * (far / d)];
    far -= d;
  }
  return LINE[LINE.length - 1];
}

// Where the dots of the walked route go.
const DOTS = Array.from({ length: Math.floor(total / 16) + 1 }, (_, i) => along(i * 16));

// What the map must not sit under. Words are measured line by line, pictures and cards as boxes.
const WORDS = "main h1, main h2, main h3, main p, main li, main dt, main dd, main label, main summary, main .btn, footer p";
const THINGS = "main img:not(.open-wallet img), main .how-phone, main .try, main .open-wallet";
/** A box in window pixels, or relative to the pinned block that holds it. */
type Box = { pin: Element | null; x0: number; x1: number; y0: number; y1: number };

function boxes(): Box[] {
  const found: Box[] = [];
  const add = (el: Element, r: DOMRect, trim = 0) => {
    if (!r.width) return;
    const pin = el.closest(".how-stage, .open-pin");
    const from = pin ? pin.getBoundingClientRect().top : -scrollY;
    found.push({ pin, x0: r.left - 14, x1: r.right + 14, y0: r.top + r.height * trim - from - 14, y1: r.bottom - from + 14 });
  };
  const range = document.createRange();
  for (const el of document.querySelectorAll(WORDS)) {
    range.selectNodeContents(el);
    for (const r of range.getClientRects()) add(el, r);
  }
  // The closed wallet leaves the top of its box empty.
  for (const el of document.querySelectorAll(THINGS)) add(el, el.getBoundingClientRect(), el.matches(".open-wallet") ? 0.22 : 0);
  return found;
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
// var(--ease), for the glide between screens.
const bezier = (t: number, a: number, b: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
function ease(x: number) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (bezier(m, 0.22, 0.24) < x) lo = m; else hi = m; }
  return bezier(lo, 0.8, 1);
}

type View = { x: number; y: number; far: number };
type Stop = View & { at: number; hidden: boolean[] };

/** The one map behind every page. It pans with the scroll on the landing page and glides between app screens. */
export function MapLayer() {
  const path = usePathname();
  const root = useRef<HTMLDivElement>(null);
  const seen = useRef<View>(null);

  useEffect(() => {
    const el = root.current!;
    const part = <T extends Element>(q: string) => el.querySelector<T & ElementCSSInlineStyle>(q)!;
    const base = part<SVGSVGElement>(".map-base"), marks = part<SVGSVGElement>(".map-marks"), route = part<SVGSVGElement>(".map-route");
    const lens = part<HTMLElement>(".map-lens"), lit = part<SVGSVGElement>(".map-lens > svg");
    const trail = part<SVGPathElement>(".map-trail"), coin = part<SVGGElement>(".map-coin");
    const landmarks = [...marks.querySelectorAll<SVGGElement>(":scope > g")];
    const landing = path === "/";
    const still = calm();
    let w = 0, h = 0, scale = 1, heroEnd = 0, frame = 0, idle = 0, later = 0, walked = "";
    let stops: Stop[] = [], words: Box[] = [];
    let glide = seen.current && !still ? { from: seen.current, start: performance.now() } : null;
    const pointer = { x: 0, y: 0 }, glow = { x: 0, y: 0 };

    const camera = ({ at, screen }: Spot) => ({
      x: clamp(screen[0] * w - at[0] * scale, w - 3200 * scale, 0),
      y: clamp(screen[1] * h - at[1] * scale, h - 2400 * scale, 0),
    });
    /** Which landmarks would lie under words once the window rests at `scroll`. */
    const under = (cam: { x: number; y: number }, scroll: number) => {
      const tops = words.map((b) => (b.pin ? parseFloat(getComputedStyle(b.pin).top) || 0 : -scroll));
      return landmarks.map((mark) => {
        const m = mark.getBBox();
        const x = cam.x + m.x * scale, y = cam.y + m.y * scale;
        return words.some((b, i) => x < b.x1 && x + m.width * scale > b.x0 && y < b.y1 + tops[i] && y + m.height * scale > b.y0 + tops[i]);
      });
    };
    /** The view for this scroll position, and the landmarks to put away in it. */
    const target = (): View & { hidden?: boolean[] } => {
      const next = stops.findIndex((s) => s.at > scrollY);
      if (next <= 0) return stops[next === 0 ? 0 : stops.length - 1];
      const a = stops[next - 1], b = stops[next];
      const t = (scrollY - a.at) / (b.at - a.at), k = t * t * (3 - 2 * t);
      return { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), far: mix(a.far, b.far, k), hidden: (t < 0.5 ? a : b).hidden };
    };

    const draw = (now: number) => {
      frame = 0;
      if (!stops.length) return;
      const { hidden, ...there } = target();
      let view: View = there;
      if (glide) {
        const t = clamp((now - glide.start) / 1100, 0, 1), k = ease(t), { from } = glide;
        view = { x: mix(from.x, view.x, k), y: mix(from.y, view.y, k), far: mix(from.far, view.far, k) };
        if (t === 1) glide = null;
      }
      seen.current = view;
      el.dataset.ready = "";
      const place = `translate3d(${view.x.toFixed(1)}px, ${view.y.toFixed(1)}px, 0) scale(${scale})`;
      base.style.transform = marks.style.transform = route.style.transform = place;
      landmarks.forEach((mark, i) => { mark.style.opacity = hidden?.[i] ? "0" : ""; });
      // The first screen is the quietest; the map comes up to full strength as it scrolls away.
      const gone = landing ? clamp((scrollY - heroEnd + innerHeight) / innerHeight, 0, 1) : 1;
      base.style.opacity = marks.style.opacity = (0.6 + 0.4 * gone).toFixed(3);

      // Narrow screens do not show the walk, so they do not pay for it.
      if (landing && !still && w >= 896) {
        const tops = new Map<Element | null, number>([[null, -scrollY]]);
        for (const b of words) if (!tops.has(b.pin)) tops.set(b.pin, b.pin!.getBoundingClientRect().top);
        // The walk never runs through words: dots that would are left out.
        const clear = ([px, py]: Point) => {
          const x = view.x + px * scale, y = view.y + py * scale;
          return x > -9 && x < w + 9 && y > -9 && y < h + 9 && !words.some((b) => x > b.x0 && x < b.x1 && y > b.y0 + tops.get(b.pin)! && y < b.y1 + tops.get(b.pin)!);
        };
        const d = DOTS.slice(0, Math.floor(view.far / 16) + 1).filter(clear).map(([x, y]) => `M${x.toFixed(0)} ${y.toFixed(0)}h0`).join("");
        if (d !== walked) trail.setAttribute("d", (walked = d));
        const head = along(view.far);
        coin.setAttribute("transform", `translate(${head.join(" ")})`);
        coin.style.opacity = clear(head) ? "" : "0";
      }
      glow.x += (pointer.x - glow.x) * 0.2;
      glow.y += (pointer.y - glow.y) * 0.2;
      lens.style.transform = `translate3d(${glow.x - 210}px, ${glow.y - 210}px, 0)`;
      lit.style.transform = `translate3d(${(view.x - glow.x + 210).toFixed(1)}px, ${(view.y - glow.y + 210).toFixed(1)}px, 0) scale(${scale})`;
      if (glide || Math.hypot(pointer.x - glow.x, pointer.y - glow.y) > 0.5) ask();
    };
    const ask = () => { frame ||= requestAnimationFrame(draw); };

    const measure = () => {
      w = el.clientWidth;
      h = el.clientHeight;
      scale = Math.max(matchMedia("(min-width: 56rem)").matches ? 1 : 0.6, w / 3200, h / 2400);
      words = boxes();
      const stop = (at: number, cam: { x: number; y: number }, far = 0): Stop => ({ at, ...cam, far, hidden: under(cam, at) });
      if (!landing) {
        stops = [stop(0, camera(APP[path] ?? APP[path.startsWith("/bookings/") ? "/bookings/[id]" : "/wallet"]))];
      } else {
        const end = document.documentElement.scrollHeight - innerHeight;
        stops = [...document.querySelectorAll<HTMLElement>("[data-place]")].flatMap((section) => {
          const names = section.dataset.place!.split(" ");
          const box = section.getBoundingClientRect(), top = box.top + scrollY;
          if (names[0] === "hero") heroEnd = top + box.height;
          // One place rests with the section centred. A pinned section has one for its start and one for its end.
          const at = names.length > 1 ? [top, top + box.height - innerHeight] : [top + (box.height - innerHeight) / 2];
          // Without motion the map stays on the first place while the page moves over it.
          return names.map((name, i) => stop(clamp(at[i], 0, end), camera(TOUR[still ? "hero" : name]), still ? 0 : FAR[name]));
        });
      }
      ask();
    };
    const soon = () => { clearTimeout(later); later = window.setTimeout(measure, 150); };

    const off = () => { delete lens.dataset.on; };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      if (!("on" in lens.dataset)) { glow.x = pointer.x; glow.y = pointer.y; lens.dataset.on = ""; }
      clearTimeout(idle);
      idle = window.setTimeout(off, 1500);
      ask();
    };

    el.toggleAttribute("data-route", landing);
    measure();
    // Words may still be on their way in; read their places again once they have landed.
    const settled = window.setTimeout(measure, 1200);
    // Page height and content both move the words about.
    const grown = new ResizeObserver(soon);
    grown.observe(document.documentElement);
    const changed = new MutationObserver(soon);
    changed.observe(document.body, { childList: true, subtree: true });
    addEventListener("resize", measure);
    addEventListener("scroll", ask, { passive: true });
    if (!still && matchMedia("(pointer: fine) and (hover: hover)").matches) {
      addEventListener("pointermove", move, { passive: true });
      document.documentElement.addEventListener("pointerleave", off);
    }
    return () => {
      grown.disconnect();
      changed.disconnect();
      removeEventListener("resize", measure);
      removeEventListener("scroll", ask);
      removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", off);
      clearTimeout(idle);
      clearTimeout(later);
      clearTimeout(settled);
      cancelAnimationFrame(frame);
    };
  }, [path]);

  return (
    <>
      <MapDefs />
      <div className="map" ref={root} aria-hidden>
        <svg className="map-sheet map-base"><use href="#soi-map" /></svg>
        <svg className="map-sheet map-marks"><Marks /></svg>
        <div className="map-lens"><svg className="map-sheet"><use href="#soi-roads" /></svg></div>
        <svg className="map-sheet map-route">
          <path className="map-trail" />
          <g className="map-coin" transform={`translate(${TOUR.hero.at.join(" ")})`}><circle r="13" /><text y="6">฿</text></g>
        </svg>
      </div>
    </>
  );
}
