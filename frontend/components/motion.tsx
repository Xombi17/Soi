"use client";
import { useEffect, useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

// One observer for everything on the page that still waits to be scrolled to.
const waiting = new Set<HTMLElement>();
let watch: IntersectionObserver | undefined;

function show(found: HTMLElement[]) {
  // Read every place first, then write. Order is what the eye sees, not the order in the code.
  const placed = found.map((el) => ({ el, box: el.getBoundingClientRect() })).sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left);
  placed.forEach(({ el }, i) => {
    waiting.delete(el);
    watch?.unobserve(el);
    el.style.setProperty("--i", String(Math.min(i, 6)));
    el.dataset.rise = "go";
    // "done" stays, or the element's own arrival animation would start over.
    setTimeout(() => { if (el.dataset.rise === "go") { el.dataset.rise = "done"; el.style.removeProperty("--i"); } }, 1700);
  });
}

/** The observer ignores the last tenth of the window, so at the end of the page the rest has to be let in here. */
function atEnd() {
  if (!waiting.size || scrollY + innerHeight * 1.1 < document.documentElement.scrollHeight) return;
  show([...waiting].filter((el) => { const box = el.getBoundingClientRect(); return box.height > 0 && box.top < innerHeight && box.bottom > 0; }));
}

/** Hides what is below the fold until it is scrolled to. `top` says where an element starts. */
function riseLater(all: HTMLElement[], top: (el: HTMLElement) => number) {
  if (calm()) return;
  // Something with no box (display: none) has no place to be scrolled to.
  const mine = all.filter((el) => el.getClientRects().length && top(el) >= innerHeight * 0.9);
  if (!mine.length) return;
  if (!watch) {
    watch = new IntersectionObserver((entries) => show(entries.filter((e) => e.isIntersecting).map((e) => e.target as HTMLElement)), { rootMargin: "0px 0px -10% 0px" });
    addEventListener("scroll", atEnd, { passive: true });
    new ResizeObserver(atEnd).observe(document.documentElement);
  }
  for (const el of mine) { el.dataset.rise = "wait"; waiting.add(el); watch.observe(el); }
  // A new screen of the same height changes no size and may never scroll, so look once.
  requestAnimationFrame(atEnd);
  return () => { for (const el of mine) { waiting.delete(el); watch?.unobserve(el); delete el.dataset.rise; } };
}

/** Each direct child rises in when it is scrolled to; a title with `data-scan` is scanned in instead. */
export function Reveal({ as: Tag = "div", children, ...rest }: { as?: "div" | "ul" | "ol" | "section" | "footer"; className?: string; id?: string; "aria-hidden"?: boolean; inert?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useBeforePaint(() => {
    const el = ref.current;
    if (el) return riseLater([...el.children] as HTMLElement[], (c) => c.getBoundingClientRect().top);
  }, []);
  return <Tag ref={ref as never} {...rest}>{children}</Tag>;
}

// The same blocks as in motion.css.
const BLOCKS = ":scope > main > :not(section, dialog), :scope > main > section > :not(ul, dl.rows, form, .tk-held, dialog), :scope > main > section > :is(ul, dl.rows, form, .tk-held) > :not(dialog)";

/** An app screen's div. What is below the fold waits to be scrolled to; CSS brings in the rest. */
export function Arrive(props: ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  useBeforePaint(() => {
    const el = ref.current;
    // + scrollY: a new screen starts at its top, but the window may not have scrolled back yet.
    if (el) return riseLater([...el.querySelectorAll<HTMLElement>(BLOCKS)], (b) => b.getBoundingClientRect().top + scrollY);
    // The same div can go on to show a different screen.
  }, [props.className]);
  return <div ref={ref} {...props} />;
}

/** Eased wheel scrolling for the website. Touch scrolling and the app stay native. */
export function SmoothScroll() {
  useEffect(() => {
    if (calm() || !matchMedia("(pointer: fine)").matches) return;
    let stop = () => {};
    let gone = false;
    import("lenis").then(({ default: Lenis }) => {
      if (gone) return;
      const lenis = new Lenis({ autoRaf: true, lerp: 0.12, anchors: true });
      stop = () => lenis.destroy();
    });
    return () => { gone = true; stop(); };
  }, []);
  return null;
}

/** Slides its content a little slower than the page. `by` is the total travel in pixels. */
export function Drift({ by = 60, className, children }: { by?: number; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const inner = el?.firstElementChild as HTMLElement | null;
    if (!el || !inner || calm()) return;
    let frame = 0;
    const draw = () => {
      frame = 0;
      const box = el.getBoundingClientRect();
      const at = (box.top + box.height / 2) / innerHeight - 0.5;
      inner.style.transform = `translate3d(0, ${(Math.max(-0.75, Math.min(0.75, at)) * by).toFixed(1)}px, 0)`;
    };
    const ask = () => { frame ||= requestAnimationFrame(draw); };
    // Listens only while it is near the screen.
    const near = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { addEventListener("scroll", ask, { passive: true }); ask(); } else removeEventListener("scroll", ask);
    }, { rootMargin: "20% 0px" });
    near.observe(el);
    return () => { near.disconnect(); removeEventListener("scroll", ask); cancelAnimationFrame(frame); };
  }, [by]);
  return <div ref={ref} className={className}><div>{children}</div></div>;
}

/** Counts from the last value to the new one. Screen readers get only the final text. */
export function Count({ value, show }: { value: number; show(n: number): string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef(value);
  const format = useRef(show);
  format.current = show;
  useEffect(() => {
    const el = ref.current;
    const from = last.current;
    last.current = value;
    if (!el || from === value || calm()) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(t) {
      const k = Math.min(1, (t - start) / 450);
      el.textContent = format.current(k === 1 ? value : from + (value - from) * (1 - (1 - k) ** 3));
      if (k < 1) frame = requestAnimationFrame(step);
    });
    return () => { cancelAnimationFrame(frame); el.textContent = format.current(value); };
  }, [value]);
  return <><span ref={ref} aria-hidden>{show(value)}</span><span className="sr">{show(value)}</span></>;
}
