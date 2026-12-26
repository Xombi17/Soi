import { useEffect, useRef, useState } from "react";
import { calm } from "@/components/motion";

/**
 * Watches a box: says whether it is on screen, and plays its scene after `delay` each time it comes back
 * from being completely off screen. `rewind` puts the scene back to its start while nobody can see it.
 */
export function useScene(delay: number, play?: () => void, rewind?: () => void) {
  const ref = useRef<HTMLElement>(null);
  const [live, setLive] = useState(false);
  const scene = useRef(play);
  scene.current = play;
  const back = useRef(rewind);
  back.current = rewind;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let wait: ReturnType<typeof setTimeout>;
    let played = false;
    const seen = new IntersectionObserver(([e]) => {
      // A hair under 0.4: the ratio reported at the threshold can fall short of it.
      const here = e.isIntersecting && e.intersectionRatio >= 0.39;
      setLive(here);
      clearTimeout(wait);
      if (!e.isIntersecting) { played = false; back.current?.(); }
      if (here && !played && !calm()) wait = setTimeout(() => { played = true; scene.current?.(); }, delay);
    }, { threshold: [0, 0.4] });
    seen.observe(el);
    return () => { seen.disconnect(); clearTimeout(wait); };
  }, [delay]);
  return [ref, live] as const;
}
