"use client";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import cast from "@/art/wallet/cast.webp";
import cream from "@/art/wallet/cream.webp";
import front from "@/art/wallet/front.webp";
import orange from "@/art/wallet/orange.webp";
import pocket from "@/art/wallet/pocket.webp";
import strap from "@/art/wallet/strap.webp";
import { calm } from "@/components/motion";
import { Picture } from "@/components/picture";
import { Icon } from "@/components/soi";

const LAYERS = { cast, pocket, orange, cream, front, strap };
// On wide screens the wallet is also held to the screen's height.
const SIZES = "(min-width: 56rem) min(61vw, 115vh), 100vw";

const part = (p: number, from: number, to: number) => Math.max(0, Math.min(1, (p - from) / (to - from)));
const out = (t: number) => 1 - (1 - t) ** 3;

/**
 * The first screen. It stays put while the wallet opens: the strap unsnaps, then one card rises for each
 * way to pay and fills the matching link below. CSS draws it closed; without scripts or with reduced
 * motion it is simply open and does not stay put.
 */
export function WalletHero({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // The front may arrive last, and the cards must not be seen without it.
    const layers = [...el.querySelectorAll<HTMLImageElement>(".open-wallet img")];
    Promise.allSettled(layers.map((img) => img.decode())).then(() => { el.dataset.ready = ""; });
    if (calm()) return;
    let frame = 0;
    const draw = () => {
      frame = 0;
      // On short screens nothing is pinned, so the opening is spread over a little scrolling instead.
      const p = scrollY / Math.max(el.offsetHeight - innerHeight, innerHeight * 0.5);
      if (p > 1.6) return;
      el.style.setProperty("--strap", part(p, 0.04, 0.24).toFixed(4));
      el.style.setProperty("--lift", out(part(p, 0.1, 0.6)).toFixed(4));
      el.style.setProperty("--a", out(part(p, 0.2, 0.62)).toFixed(4));
      el.style.setProperty("--b", out(part(p, 0.42, 0.88)).toFixed(4));
    };
    const ask = () => { frame ||= requestAnimationFrame(draw); };
    draw();
    addEventListener("scroll", ask, { passive: true });
    addEventListener("resize", ask);
    return () => { removeEventListener("scroll", ask); removeEventListener("resize", ask); cancelAnimationFrame(frame); };
  }, []);

  return (
    <section className="open" data-place="hero" ref={ref}>
      <noscript><style>{".open{--strap:1!important;--lift:1!important;--a:1!important;--b:1!important;height:auto!important}"}</style></noscript>
      <div className="open-pin">
        <div className="hero">
          {children}
          <div className="stage">
            <div className="open-wallet">
              {Object.entries(LAYERS).map(([name, src]) => (
                <Picture key={name} src={src} data-layer={name} sizes={SIZES} first fetchPriority={name === "front" ? "high" : undefined} />
              ))}
            </div>
          </div>
        </div>
        <nav className="ways" aria-label="Two ways to travel">
          <Link href="/scan"><span>01</span>Scan to pay<Icon name="go" /></Link>
          <Link href="/bookings"><span>02</span>Book with protection<Icon name="go" /></Link>
        </nav>
      </div>
    </section>
  );
}
