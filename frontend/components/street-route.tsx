"use client";

import { useEffect, useId, useRef } from "react";

const route = "M-80 -80C-80 118 44 74 107 49C205 11 201 123 120 93C54 68 185 16 289 82";

/** The street, text and wallet link are usable before this decorative layer loads. */
export function StreetRoute() {
  const id = useId();
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = ref.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches) return;

    let cancelled = false;
    let away = false;
    let loading = false;
    let timeline: { pause(at: number): unknown; restart(): unknown; revert(): unknown } | undefined;
    svg.style.visibility = "hidden";
    const observer = new IntersectionObserver(async ([entry]) => {
      // Right off screen it goes back to the start, to be drawn again on the way back.
      if (!entry.isIntersecting) { away = true; timeline?.pause(0); return; }
      if (entry.intersectionRatio < 1 / 3) return;
      if (timeline) {
        if (away) timeline.restart();
        away = false;
        return;
      }
      away = false;
      if (loading) return;
      loading = true;
      try {
        const [{ gsap }] = await Promise.all([
          import("gsap"),
          svg.parentElement?.querySelector("img")?.decode(),
        ]);
        if (cancelled) return;
        const drawing = gsap.timeline()
          .from(svg.querySelector("mask path"), { attr: { "stroke-dashoffset": 1 }, duration: 0.48, ease: "power1.inOut" })
          .from(svg.querySelector("[data-pin]"), { opacity: 0, y: -19, scale: 0.82, duration: 0.2, ease: "power2.out" });
        if (away) drawing.pause(0);
        timeline = drawing;
      } catch {
        // Keep the static route if the image or animation chunk cannot load.
        observer.disconnect();
      } finally {
        svg.style.visibility = "";
      }
    }, { threshold: [0, 1 / 3] });
    observer.observe(svg);

    const stop = () => {
      cancelled = true;
      observer.disconnect();
      timeline?.revert();
      svg.style.visibility = "";
    };
    motion.addEventListener("change", stop, { once: true });
    return () => {
      motion.removeEventListener("change", stop);
      stop();
    };
  }, []);

  return (
    <svg ref={ref} className="last-route" viewBox="0 0 1000 666.67" aria-hidden="true">
      <mask id={id} maskUnits="userSpaceOnUse" x="-100" y="-100" width="420" height="240">
        <path d={route} fill="none" stroke="white" strokeWidth="8" pathLength="1" strokeDasharray="1" strokeDashoffset="0" />
      </mask>
      <path d={route} mask={`url(#${id})`} fill="none" stroke="var(--persimmon)" strokeWidth="4" strokeLinecap="round" strokeDasharray="7 11" />
      <g transform="translate(308 150)">
        <g data-pin="">
          <path d="M0 0C-8 -13 -32 -35 -32 -54A32 32 0 1 1 32 -54C32 -35 8 -13 0 0Z" fill="var(--persimmon)" stroke="var(--ink)" strokeWidth="3" />
          <circle cy="-54" r="11.5" fill="var(--ink)" />
        </g>
      </g>
    </svg>
  );
}
