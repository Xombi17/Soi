"use client";
import { useEffect, useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

// Every block on the page. One observer lets in those that wait, one resets those that have gone right off screen.
const blocks = new Set<HTMLElement>();
const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
let enter: IntersectionObserver | undefined;
let leave: IntersectionObserver | undefined;
// Which way the page last moved: 1 down, -1 up.
let lastY = 0;
let going = 1;
// How far off screen a block is reset: more than the longest lift (5rem), so a block in motion never resets itself.
const OFF = 120;

function settle(el: HTMLElement) {
  clearTimeout(timers.get(el));
  el.style.removeProperty("--i");
  el.style.removeProperty("--dir");
}

function show(found: HTMLElement[]) {
  // Read every place first, then write. Order is what the eye sees, from the edge the blocks come in by.
  const placed = found.filter((el) => blocks.has(el) && el.dataset.rise === "wait")
    .map((el) => ({ el, box: el.getBoundingClientRect() })).sort((a, b) => going * (a.box.top - b.box.top) || a.box.left - b.box.left);
  placed.forEach(({ el }, i) => {
    enter!.unobserve(el);
    settle(el);
    el.style.setProperty("--i", String(Math.min(i, 6)));
    el.style.setProperty("--dir", String(going));
    el.dataset.rise = "go";
    // "done" stays, or the element's own arrival animation would start over.
    timers.set(el, setTimeout(() => { el.dataset.rise = "done"; settle(el); }, 1700));
    leave!.observe(el);
  });
}

/** Quietly back to waiting, ready to arrive again. Never under the person's focus, nor something that has no box. */
function reset(el: HTMLElement) {
  if (!blocks.has(el) || !el.getClientRects().length || el.contains(document.activeElement)) return;
  // The observer also counts a block clipped to nothing (a title about to be scanned, the receipt printing) as gone. Its box does not.
  const box = el.getBoundingClientRect();
  if (box.bottom > -OFF && box.top < innerHeight + OFF) return;
  settle(el);
  el.dataset.rise = "wait";
  leave!.unobserve(el);
  enter!.observe(el);
}

/** The observer ignores the edges of the window, so at either end of the page the rest has to be let in here. */
function atEnd() {
  if (scrollY > innerHeight * 0.1 && scrollY + innerHeight * 1.1 < document.documentElement.scrollHeight) return;
  show([...blocks].filter((el) => {
    if (el.dataset.rise !== "wait") return false;
    const box = el.getBoundingClientRect();
    return box.height > 0 && box.top < innerHeight && box.bottom > 0;
  }));
}

function scrolled() {
  if (scrollY !== lastY) { going = scrollY > lastY ? 1 : -1; lastY = scrollY; }
  atEnd();
}

function watch() {
  if (enter) return;
  enter = new IntersectionObserver((entries) => show(entries.filter((e) => e.isIntersecting).map((e) => e.target as HTMLElement)), { rootMargin: "-8% 0px -10% 0px" });
  leave = new IntersectionObserver((entries) => entries.forEach((e) => { if (!e.isIntersecting) reset(e.target as HTMLElement); }), { rootMargin: `${OFF}px 0px` });
  addEventListener("scroll", scrolled, { passive: true });
  new ResizeObserver(atEnd).observe(document.documentElement);
}

/** Blocks arrive each time they are scrolled to, from above or below. `top` says where an element starts. */
function riseLater(all: HTMLElement[], top: (el: HTMLElement) => number) {
  if (calm()) return;
  // Something with no box (display: none) has no place to be scrolled to.
  const mine = all.filter((el) => el.getClientRects().length).map((el) => ({ el, below: top(el) >= innerHeight * 0.9 }));
  if (!mine.length) return;
  watch();
  lastY = scrollY;
  going = 1;
  // What is already in sight keeps its own arrival, and is only watched for leaving.
  for (const { el, below } of mine) {
    blocks.add(el);
    if (below) { el.dataset.rise = "wait"; enter!.observe(el); } else leave!.observe(el);
  }
  // A new screen of the same height changes no size and may never scroll, so look once.
  requestAnimationFrame(atEnd);
  return () => {
    for (const { el } of mine) { blocks.delete(el); enter!.unobserve(el); leave!.unobserve(el); settle(el); delete el.dataset.rise; }
  };
}

/** Each direct child rises in whenever it is scrolled to; a title with `data-scan` is scanned in instead. */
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

/** An app screen's div. CSS brings in what is in sight; the rest, and whatever has left, arrives when scrolled to. */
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
