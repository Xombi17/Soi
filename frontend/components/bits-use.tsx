import { useEffect, useRef, useState } from "react";
import { calm } from "@/components/motion";

/** Watches a box: says whether it is on screen, and plays its scene the first time, after `delay`. */
export function useScene(delay: number, play?: () => void) {
  const ref = useRef<HTMLElement>(null);
  const [live, setLive] = useState(false);
  const scene = useRef(play);
  scene.current = play;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let wait: ReturnType<typeof setTimeout>;
    let played = false;
    const seen = new IntersectionObserver(([e]) => {
      setLive(e.isIntersecting);
      clearTimeout(wait);
      if (e.isIntersecting && !played && !calm()) wait = setTimeout(() => { played = true; scene.current?.(); }, delay);
    }, { threshold: 0.4 });
    seen.observe(el);
    return () => { seen.disconnect(); clearTimeout(wait); };
  }, [delay]);
  return [ref, live] as const;
}
