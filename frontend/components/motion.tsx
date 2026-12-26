"use client";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Its direct children rise in one after another when it scrolls into view. */
export function Reveal({ as: Tag = "div", children, ...rest }: { as?: "div" | "ul" | "ol" | "section"; className?: string; id?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useBeforePaint(() => {
    const el = ref.current;
    if (!el || calm() || el.getBoundingClientRect().top < innerHeight * 0.9) return;
    el.dataset.reveal = "wait";
    let done: ReturnType<typeof setTimeout>;
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      seen.disconnect();
      el.dataset.reveal = "go";
      // Hand the children back to their own hover transitions.
      done = setTimeout(() => { delete el.dataset.reveal; }, 1100);
    }, { rootMargin: "0px 0px -12% 0px" });
    seen.observe(el);
    return () => { seen.disconnect(); clearTimeout(done); delete el.dataset.reveal; };
  }, []);
  return <Tag ref={ref as never} {...rest}>{children}</Tag>;
}

/** Eased wheel scrolling for the website. Touch scrolling and the app stay native. */
export function SmoothScroll() {
  useEffect(() => {
    if (calm() || !matchMedia("(pointer: fine)").matches) return;
    let stop = () => {};
    let gone = false;
    import("lenis").then(({ default: Lenis }) => {
      if (gone) return;
      const lenis = new Lenis({ autoRaf: true, lerp: 0.12, anchors: { offset: -88 } });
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
