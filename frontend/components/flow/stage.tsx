"use client";
import { memo, useEffect, useRef, useState, type CSSProperties } from "react";
import cup from "@/art/cup.webp";
import lock from "@/art/lock.webp";
import scales from "@/art/scales.webp";
import scooter from "@/art/scooter.webp";
import wallet from "@/art/wallet.webp";
import { Roll } from "@/components/mode-morph";
import { Art, Logo } from "@/components/soi";
import { TokenCoin } from "@/components/token";
import type { FlowId, Mark, Move, Place, Step, Story } from "@/lib/flow/types";
import { usdcText } from "@/lib/flow/story";
import { along, coaster, route, spots, Streets, tagShift, Trail, type Size } from "./roads";

const load = () => Promise.all([import("gsap"), import("gsap/MotionPathPlugin")]).then(([{ gsap }, { MotionPathPlugin }]) => {
  gsap.registerPlugin(MotionPathPlugin);
  return gsap;
});

const PLACES: Record<FlowId, Place[]> = { pay: ["traveller", "contract", "seller", "soi"], book: ["traveller", "contract", "seller", "jurors"] };

const NAMES: Record<Place, string> = { traveller: "Traveller", contract: "Contract", seller: "Shop", soi: "Soi", jurors: "Jurors" };

/** One fixed role each, so that a jury knows who is who. The coaster, the tick and the "!" show the state. */
const ROLES: Record<Exclude<Place, "contract" | "seller">, string> = {
  traveller: "Pays in USDC", soi: "Pays the shop, then gets the USDC", jurors: "Three strangers, only if needed",
};

const ART: Partial<Record<Place, { src: typeof cup; sizes: string }>> = {
  traveller: { src: wallet, sizes: "(min-width: 56rem) 17vw, 32vw" },
  contract: { src: lock, sizes: "(min-width: 56rem) 17vw, 28vw" },
  seller: { src: cup, sizes: "(min-width: 56rem) 17vw, 33vw" },
  jurors: { src: scales, sizes: "(min-width: 56rem) 16vw, 32vw" },
};

/** What every place shows once these steps are over. `active` belongs to one step only. */
function after(steps: Step[]) {
  const marks: Partial<Record<Place, Mark>> = {};
  for (const step of steps) {
    for (const place of Object.keys(marks) as Place[]) if (marks[place] === "active") delete marks[place];
    Object.assign(marks, step.marks);
  }
  return marks;
}

/** Which way the ruling went, read from where the money goes in it. */
function ruling(story: Story): "H" | "T" | "½" | undefined {
  const moves = story.steps.find((s) => s.id === "ruled")?.moves.filter((m) => m.coin === "usdc" && m.from === "contract");
  if (!moves?.length) return;
  const host = moves.some((m) => m.to === "seller"), payer = moves.some((m) => m.to === "traveller");
  return host && payer ? "½" : host ? "H" : "T";
}

/** Beside or under whoever received, so it covers neither their picture nor their name. */
function Stamp({ size, flow, to, text }: { size: Size; flow: FlowId; to: Place; text: string }) {
  const [x, y] = spots(size.phone)[to];
  const c = coaster(size, to);
  let at: CSSProperties, side = "middle";
  if (size.phone) {
    // Narrow screens have room only on the streets between the rows.
    at = { left: `clamp(7rem, ${x * 100}%, 100% - 7rem)`, top: `${(to === "traveller" || to === "contract" ? 0.3 : 0.69) * 100}%` };
  } else if (to === "traveller") {
    at = { left: `max(9rem, ${x * 100}%)`, top: y * size.h + c / 2 + 96 };
  } else {
    side = to === "contract" ? "after" : "before";
    at = { left: x * size.w + (to === "contract" ? 1 : -1) * (c * 0.66 + 16), top: y * size.h };
  }
  return <b className="lv-stamp" data-flow={flow} data-side={side} style={at}>{text}</b>;
}

function Coin({ move, shift }: { move: Move; shift?: number }) {
  const label = move.simulated && !/simulated/i.test(move.label) ? `${move.label}, simulated` : move.label;
  return (
    <div className="lv-coin" data-coin={move.coin} data-simulated={move.simulated || undefined}>
      <div>
        <span className="lv-disc">
          {move.coin === "usdc" ? <TokenCoin id="USDC" /> : move.coin === "eth" ? <TokenCoin id="ETH" /> : move.coin === "baht" ? <b>฿</b>
            : <svg viewBox="0 0 24 24"><path d="M4 3h11l5 5v13H4z" /><path d="M15 3v5h5M7 12h10M7 16h7" /></svg>}
        </span>
        <span className="lv-tag" style={shift === undefined ? undefined : { translate: `${shift}% 0` }}>{label}</span>
        {move.stops && <b className="lv-bang">!</b>}
      </div>
    </div>
  );
}

type Props = { story?: Story; flow: FlowId; at: number; run: number; frozen: boolean; still: boolean; onDone(run: number): void };

/** The money on its streets. One timeline per step, rebuilt whenever the step, the story or the size changes. */
export const Stage = memo(function Stage({ story, flow, at, run, frozen, still, onDone }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>();
  const [held, setHeld] = useState<{ scene: string; value: bigint }>();
  const [settled, setSettled] = useState("");
  const [broken, setBroken] = useState(false);
  const timeline = useRef<{ paused(value: boolean): unknown } | undefined>(undefined);
  const paused = useRef(frozen);
  const done = useRef(onDone);
  paused.current = frozen;
  done.current = onDone;

  useEffect(() => {
    const el = root.current!;
    const seen = new ResizeObserver(() => {
      const next = { w: el.clientWidth, h: el.clientHeight, phone: !matchMedia("(min-width: 56rem)").matches };
      setSize((was) => (was && was.w === next.w && was.h === next.h && was.phone === next.phone ? was : next));
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const step = story?.steps[at];
  const scene = story ? `${story.key}:${at}:${step?.id}:${run}:${size?.w}x${size?.h}` : "rest";
  const quiet = still || broken;

  useEffect(() => { timeline.current?.paused(frozen); }, [frozen]);

  useEffect(() => {
    if (!step || !size) return;
    const el = root.current!;
    const finish = () => { setHeld({ scene, value: step.held }); setSettled(scene); done.current(run); };
    if (quiet) { finish(); return; }
    let gone = false;
    let kill: (() => void) | undefined;
    load().then((gsap) => {
      if (gone) return;
      const pushes = el.querySelectorAll<HTMLElement>("[data-push]");
      const push = (place: Place) => el.querySelector<HTMLElement>(`[data-push="${place}"]`);
      const coins = el.querySelectorAll<HTMLElement>(".lv-coin");
      const trails = el.querySelectorAll<SVGGElement>("[data-now] .lv-trail");
      const tl = gsap.timeline({ paused: paused.current, onComplete: finish });
      step.moves.forEach((move, i) => {
        const coin = coins[i], body = coin.firstElementChild!, dots = [...trails[i].children] as SVGCircleElement[];
        const path = route(size, move.from, move.to);
        const end = move.stops ? 0.5 : 1;
        const money = move.coin !== "note";
        const balance = () => setHeld({ scene, value: step.held });
        const tag = coin.querySelector<HTMLElement>(".lv-tag")!;
        const hang = (share: number) => { tag.style.translate = `${tagShift(path, share, end)}% 0`; };
        gsap.set(coin, { x: path.line[0][0], y: path.line[0][1] });
        hang(0);
        tl.set(coin, { visibility: "visible" });
        if (money && move.from === "contract") tl.call(balance);
        const sender = push(move.from), receiver = push(move.to);
        if (sender) tl.fromTo(sender, { scale: 1 }, { scale: 0.9, duration: 0.14, yoyo: true, repeat: 1, ease: "power1.inOut" });
        const travel = gsap.to(coin, {
          motionPath: { path: path.d, end }, duration: move.stops ? 1 : 1.6, ease: move.stops ? "power2.out" : "power2.inOut",
          onUpdate: () => { const reached = travel.ratio * end; hang(reached); for (const dot of dots) dot.style.opacity = Number(dot.dataset.u) <= reached ? "1" : "0"; },
        });
        tl.add(travel, "<0.1");
        if (move.stops) {
          tl.call(() => { coin.dataset.stopped = ""; });
          tl.fromTo(body, { x: -12 }, { x: 0, duration: 0.6, ease: "elastic.out(1.2, 0.2)", immediateRender: false });
          return;
        }
        if (money && move.to === "contract") tl.call(balance);
        tl.to(body, { autoAlpha: 0, scale: 0.5, duration: 0.25 });
        if (receiver) tl.to(receiver, { y: -18, duration: 0.16, ease: "power2.out" }, "<").to(receiver, { y: 0, duration: 0.45, ease: "back.out(3)" });
      });
      if (!step.moves.length) tl.to({}, { duration: 0.3 });
      timeline.current = tl;
      kill = () => { tl.kill(); if (pushes.length) gsap.set(pushes, { clearProps: "transform" }); };
    }, () => { if (!gone) setBroken(true); });
    return () => { gone = true; kill?.(); timeline.current = undefined; };
    // The scene names the record, step, replay and size; a fresh copy of the same story must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, quiet]);

  const before = story?.steps.slice(0, at) ?? [];
  const over = settled === scene;
  const marks = after(before);
  for (const place of Object.keys(marks) as Place[]) if (marks[place] === "active") delete marks[place];
  if (step) {
    if (over) Object.assign(marks, step.marks);
    else for (const [place, mark] of Object.entries(step.marks) as [Place, Mark][]) if (mark === "active") marks[place] = mark;
  }
  const balance = held?.scene === scene ? held.value : before.at(-1)?.held ?? 0n;

  const places = PLACES[flow];
  const where = spots(size?.phone ?? false);
  const votes = step && ["voting", "appeal", "ruled"].includes(step.id) && flow === "book";
  // Live juries are not counted out to us, so their discs only show a side once the ruling is in.
  const side = story && (story.kind === "simulation" || step?.id === "ruled") ? ruling(story) : undefined;
  const receiver = step?.moves.at(-1)?.to ?? "contract";

  return (
    <div className="lv-map" ref={root} aria-hidden data-frozen={frozen || undefined}>
      {size && (
        <>
          <svg width={size.w} height={size.h}>
            <Streets size={size} places={places} />
            {before.flatMap((s, i) => s.moves.map((move, j) => <Trail key={`${story!.key}:${i}:${j}`} size={size} move={move} old />))}
            <g key={scene} data-now>{step?.moves.map((move, j) => <Trail key={j} size={size} move={move} hidden={!quiet} />)}</g>
          </svg>
          {places.map((place) => {
            const mark = marks[place] ?? "idle";
            const art = place === "seller" && flow === "book" ? { src: scooter, sizes: ART.seller!.sizes } : ART[place];
            const [x, y] = where[place];
            return (
              <div key={place} className="lv-place" data-place-name={place} data-mark={mark} style={{ left: `${x * 100}%`, top: `${y * 100}%`, "--c": `${coaster(size, place)}px` } as CSSProperties}>
                <i className="lv-coaster" />
                <span className="lv-push" data-push={place}>
                  {art ? <Art className="lv-art" src={art.src} sizes={art.sizes} first /> : <span className="lv-sign"><Logo /></span>}
                </span>
                {mark === "done" && <svg className="lv-tick" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7" /></svg>}
                {mark === "stopped" && <b className="lv-bang">!</b>}
                <p className="lv-name">
                  <b>{place === "seller" && flow === "book" ? "Host" : NAMES[place]}</b>
                  {place !== "contract" ? <span>{place !== "seller" ? ROLES[place] : flow === "pay" ? "Gets ordinary baht" : story?.kind === "simulation" ? "Rents out a scooter" : "Offers the booking"}</span>
                    : !story ? <span>Holds the money</span>
                      : <span className="lv-held">{balance ? <>holds <b><Roll value={usdcText(balance)} /></b></> : <b>empty</b>}</span>}
                </p>
              </div>
            );
          })}
          {votes && (
            <div key={`votes-${scene}`} className="lv-votes" data-side={side} style={{ left: `${where.jurors[0] * 100}%`, top: `${where.jurors[1] * 100}%` }}>
              {[0, 1, 2].map((i) => <i key={i} style={{ "--i": i } as CSSProperties}><b>{side}</b></i>)}
            </div>
          )}
          <div key={`coins-${scene}`} className="lv-coins">
            {step?.moves.map((move, i) => {
              if (!quiet) return <Coin key={i} move={move} />;
              const path = route(size, move.from, move.to), end = move.stops ? 0.5 : 1;
              const spot = along(path, end);
              return (
                <div key={i} className="lv-rest" data-stopped={move.stops || undefined} style={{ transform: `translate(${spot.x}px, ${spot.y - i * 44}px)` }}><Coin move={move} shift={tagShift(path, end, end)} /></div>
              );
            })}
          </div>
          {over && step?.stamp && <Stamp key={`stamp-${scene}`} size={size} flow={flow} to={receiver} text={step.stamp} />}
        </>
      )}
    </div>
  );
});
