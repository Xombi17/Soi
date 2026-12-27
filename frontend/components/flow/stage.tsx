"use client";
import { memo, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { bahtText, usdcText } from "@/lib/flow/story";
import type { FlowId, Story } from "@/lib/flow/types";
import { stepAt, usedArrows, viewMoves, waitingAt, type ArrowId, type Spot, type ViewMove } from "@/lib/flow/view";
import { arrow, chart, coinSize, HEIGHTS, walk, WIDTH, type Box, type Chart } from "./chart";
import { Picture } from "./pictures";

const load = () => import("gsap").then((m) => m.gsap);

const NAMES: Record<FlowId, Partial<Record<Spot, [number | undefined, string]>>> = {
  pay: { traveller: [undefined, "Traveller"], price: [1, "Price"], safe: [2, "Money locked"], payout: [3, "Shop payout"], seller: [undefined, "Shop"] },
  book: { traveller: [undefined, "Traveller"], price: [1, "Booking"], safe: [2, "Money locked"], seller: [undefined, "Host"], jurors: [undefined, "Court"] },
};

/** The chart is drawn for USDC; an example payment is in tUSD. */
const inToken = (text: string, story: Story | undefined) => (story?.token ? text.replaceAll("USDC", story.token) : text);

/** The one short line under each name. */
function words(spot: Spot, story: Story | undefined, flow: FlowId, phone: boolean, money: string): string[] {
  const real = story?.kind === "real";
  if (spot === "traveller") return ["Pays with USDC"];
  if (spot === "safe") return [money];
  if (spot === "payout") return phone ? ["Records a payout reference"] : ["Records a", "payout reference"];
  if (spot === "seller") return [flow === "pay" ? "QR recipient" : "Gets paid after"];
  if (spot === "jurors") return ["Kleros court"];
  if (flow === "book") return ["Asks for", real ? "a booking" : "a service"];
  return story?.satang !== undefined ? [`${bahtText(story.satang)} =`, usdcText(story.usdc)] : ["Baht price", "in USDC"];
}

function Token({ move, phone }: { move: ViewMove; phone: boolean }) {
  const note = move.coin === "note";
  const [w, h] = coinSize(move.coin, move.label, phone);
  return (
    <g className="lv-token" data-move data-coin={move.coin} data-simulated={move.simulated || undefined} style={{ visibility: "hidden" }}>
      <g data-inner>
        <rect className="lv-bill" x={-w / 2} y={-h / 2} width={w} height={h} />
        {!note && <rect className="lv-inset" x={-w / 2 + 4} y={-h / 2 + 4} width={w - 8} height={h - 8} />}
        <text y={note ? 6 : 8} textAnchor="middle">{move.label}</text>
        <g className="lv-failed">
          <circle cx={w / 2} cy={-h / 2} r="17" />
          <path d={`M${w / 2 - 7} ${-h / 2 - 7}l14 14m0-14l-14 14`} />
          <text x={phone ? -w / 2 - 46 : 0} y={phone ? 10 : h / 2 + 30} textAnchor="middle">Failed</text>
        </g>
      </g>
    </g>
  );
}

/** `part` stops the colour that far along, without a head: money that did not arrive. */
function Arrow({ c, id, className, part }: { c: Chart; id: ArrowId; className: string; part?: number }) {
  const a = arrow(c.arrows[id]!.points, 24);
  return (
    <g className={className}>
      <path d={a.d} style={part === undefined ? undefined : { strokeDasharray: `${a.long} ${a.long}`, strokeDashoffset: a.long - part }} />
      {part === undefined && <polygon points={a.head} />}
    </g>
  );
}

/** Half of one arrow, in its own units: where a payment that failed stopped. */
const middle = (c: Chart, move: ViewMove) => walk(c, move.legs).total / 2;

type Props = { story?: Story; flow: FlowId; at: number; run: number; frozen: boolean; still: boolean; onDone(run: number): void; onBox(step: number): void };
type Now = { scene: string; lit?: Spot; held?: bigint };

/** The flow chart, whole at rest. One timeline per step moves the money along its arrows. */
export const Stage = memo(function Stage({ story, flow, at, run, frozen, still, onDone, onBox }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ phone: false, h: 470 });
  const [now, setNow] = useState<Now>({ scene: "" });
  const [broken, setBroken] = useState(false);
  const timeline = useRef<{ paused(value: boolean): unknown } | undefined>(undefined);
  const paused = useRef(frozen);
  const done = useRef(onDone);
  paused.current = frozen;
  done.current = onDone;

  useEffect(() => {
    const el = root.current!;
    const seen = new ResizeObserver(() => {
      const phone = !matchMedia("(min-width: 56rem)").matches;
      // The chart takes the shape of its room, so it fills it without letterboxing.
      const [least, most] = HEIGHTS[flow];
      // The drawing keeps a margin of its own, which is not part of its room.
      const h = phone ? 0 : Math.round(Math.min(most, Math.max(least, (el.clientHeight / (el.clientWidth - 48)) * WIDTH)));
      setView((was) => (was.phone === phone && was.h === h ? was : { phone, h }));
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, [flow]);

  const c = chart(flow, view.phone, view.h || 470);
  const step = story?.steps[at];
  const scene = `${story?.key}:${at}:${step?.id}:${run}:${view.phone}:${view.h}`;
  const quiet = still || broken;
  const moves = step ? viewMoves(step) : [];
  const before = story?.steps.slice(0, at) ?? [];

  useEffect(() => { timeline.current?.paused(frozen); }, [frozen]);

  useEffect(() => {
    if (!step) return;
    const el = root.current!;
    const finish = () => {
      setNow({ scene, held: step.held, lit: moves.findLast((m) => !m.stops)?.to ?? waitingAt(step) });
      done.current(run);
    };
    if (quiet) { finish(); return; }
    let gone = false;
    let kill: (() => void) | undefined;
    load().then((gsap) => {
      if (gone) return;
      const tokens = el.querySelectorAll<SVGGElement>("[data-move]");
      const tl = gsap.timeline({ paused: paused.current, onComplete: finish });
      const show = (next: Omit<Now, "scene">) => setNow((was) => ({ held: was.scene === scene ? was.held : undefined, ...next, scene }));
      // On a phone the chart is taller than the screen, so the page goes to where the money is going.
      const follow = (spot: Spot) => {
        const box = view.phone && (at > 0 || scrollY > 0) && el.querySelector(`[data-hop="${spot}"]`);
        if (!box) return;
        const r = box.getBoundingClientRect(), foot = document.querySelector<HTMLElement>(".lv-foot")?.offsetHeight ?? 0;
        if (r.top < 0 || r.bottom > innerHeight - foot) scrollTo({ top: scrollY + r.top - (innerHeight - foot - r.height) / 2, behavior: "smooth" });
      };
      moves.forEach((move, i) => {
        const token = tokens[i], inner = token.querySelector("[data-inner]")!;
        const path = walk(c, move.legs);
        const money = move.coin !== "note";
        const [start, arrival] = path.ends(coinSize(move.coin, move.label, view.phone));
        const goal = move.stops ? path.total / 2 : arrival, painted = move.stops ? path.total / 2 : path.total;
        const fills = move.legs.map((_, j) => el.querySelector<SVGGElement>(`[data-fill="${i}-${j}"]`));
        const proxy = { t: path.clock(start) };
        const draw = () => {
          const d = path.where(proxy.t);
          token.setAttribute("transform", `translate(${path.at(d)})`);
          // The colour follows the money and reaches the end with it.
          const reach = goal > start ? Math.max(0, (d - start) / (goal - start)) * painted : painted;
          fills.forEach((fill, j) => {
            if (!fill) return;
            const shaft = fill.firstElementChild as SVGPathElement, long = Number(shaft.dataset.long);
            const done = Math.max(0, reach - path.spans[j].from);
            shaft.style.strokeDashoffset = `${long - Math.min(long, done)}`;
            shaft.style.opacity = done > 0.5 ? "1" : "0";
            (fill.lastElementChild as SVGPolygonElement).style.opacity = reach >= path.spans[j].to - 0.5 ? "1" : "0";
          });
        };
        draw();
        tl.call(() => { show({ lit: undefined }); follow(move.stops ? move.from : move.to); }, undefined, i ? ">0.25" : 0);
        tl.set(token, { visibility: "visible" });
        if (money && move.from === "safe") tl.call(() => show({ held: step.held }));
        tl.to(proxy, { t: path.clock(goal), duration: move.stops ? 1.2 : 1.6, ease: move.stops ? "power2.out" : "power2.inOut", onUpdate: draw });
        if (move.stops) {
          tl.call(() => { token.dataset.stopped = ""; });
          tl.fromTo(inner, { x: -16 }, { x: 0, duration: 0.7, ease: "elastic.out(1.2, 0.2)", immediateRender: false });
          return;
        }
        tl.call(() => show(money && move.to === "safe" ? { lit: move.to, held: step.held } : { lit: move.to }));
        tl.to(inner, { autoAlpha: 0, duration: 0.15 });
        const box = el.querySelector(`[data-hop="${move.to}"]`);
        if (box) tl.fromTo(box, { y: 0 }, { y: -12, duration: 0.16, yoyo: true, repeat: 1, ease: "power2.out", immediateRender: false }, "<");
      });
      if (!moves.length) tl.call(() => { const spot = waitingAt(step); show({ lit: spot }); if (spot) follow(spot); }, undefined, 0.1).to({}, { duration: 0.6 });
      timeline.current = tl;
      kill = () => { tl.kill(); gsap.set(el.querySelectorAll("[data-hop]"), { clearProps: "transform" }); };
    }, () => { if (!gone) setBroken(true); });
    return () => { gone = true; kill?.(); timeline.current = undefined; };
    // The scene names the record, step, replay and shape; a fresh copy of the same story must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, quiet]);

  const current = now.scene === scene ? now : undefined;
  const held = current?.held ?? before.at(-1)?.held ?? 0n;
  const used = story && usedArrows(story);
  const failed = before.flatMap((s) => viewMoves(s).filter((m) => m.stops));
  const travelled = before.flatMap((s) => viewMoves(s).filter((m) => m.coin !== "note")
    .flatMap((m) => m.legs.map((l) => ({ id: l.arrow, coin: m.coin, part: m.stops ? middle(c, m) : undefined }))));
  const paid = before.some((s) => s.held > 0n);
  const money = held ? "Nobody can take it yet" : paid ? "Empty again" : "Waiting for the money";

  const box = ([spot, b]: [Spot, Box]) => {
    const [number, name] = NAMES[flow][spot]!;
    const [x, y, w, h] = b.rect;
    const target = story ? stepAt(story, spot) : -1;
    const click = target < 0 ? {} : {
      role: "button", tabIndex: 0, "aria-label": `Show the step at ${name}`, onClick: () => onBox(target),
      onKeyDown: (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onBox(target); } },
    };
    const inside = spot === "price" || spot === "safe" || spot === "payout";
    const anchor = b.side ? "start" : "middle";
    const [ax, ay, size] = b.art;
    return (
      <g key={spot} className="lv-box" data-inside={inside || undefined} data-lit={current?.lit === spot || undefined} {...click}>
        <g data-hop={spot}>
          <rect className="lv-edge" x={x} y={y} width={w} height={h} />
          <g transform={`translate(${ax} ${ay}) scale(${size / 100})`} aria-hidden><Picture spot={spot} flow={flow} open={!held} /></g>
          <text className="lv-name" x={b.title[0]} y={b.title[1]} textAnchor={anchor}>
            {number && <tspan className="lv-number">{number}</tspan>}{number && " "}{name}
          </text>
          {b.amount && <text className="lv-amount" x={b.amount[0]} y={b.amount[1]} textAnchor={anchor}>{inToken(story ? (held ? usdcText(held) : "0 USDC") : "– USDC", story)}</text>}
          {words(spot, story, flow, view.phone, money).map((line, i) => <text key={i} className="lv-words" x={b.line[0]} y={b.line[1] + i * 22} textAnchor={anchor}>{inToken(line, story)}</text>)}
        </g>
      </g>
    );
  };

  const [fx, fy, fw, fh] = c.frame;
  return (
    <div className="lv-chart" ref={root}>
      <svg viewBox={`0 0 ${c.w} ${c.h}`} role="group" aria-label={`How ${flow === "pay" ? "paying a shop" : "a Kleros dispute"} works in the Soi app`}>
        <rect className="lv-frame" x={fx} y={fy} width={fw} height={fh} />
        <text className="lv-heading" x={c.heading[0]} y={c.heading[1]}>Soi app</text>
        {(Object.keys(c.arrows) as ArrowId[]).map((id) => <Arrow key={id} c={c} id={id} className={used && !used.has(id) ? "lv-arrow lv-unused" : "lv-arrow"} />)}
        {travelled.map((t, i) => <Arrow key={i} c={c} id={t.id} className={`lv-fill lv-${t.coin}`} part={t.part} />)}
        <g key={scene}>
          {moves.map((move, i) => move.coin !== "note" && move.legs.map((leg, j) => {
            const a = arrow(c.arrows[leg.arrow]!.points, 24);
            // A stopped payment fills only as far as it came.
            const hidden = quiet ? (move.stops ? a.long - middle(c, move) : 0) : a.long;
            return (
              <g key={`${i}-${j}`} className={`lv-fill lv-${move.coin}`} data-fill={`${i}-${j}`}>
                <path d={a.d} data-long={a.long} style={{ strokeDasharray: `${a.long} ${a.long}`, strokeDashoffset: hidden, opacity: quiet ? 1 : 0 }} />
                <polygon points={a.head} style={{ opacity: quiet && !move.stops ? 1 : 0 }} />
              </g>
            );
          }))}
        </g>
        {Object.values(c.arrows).map(({ label }, i) => label && (
          <text key={i} className="lv-label" textAnchor={label.anchor ?? "middle"} transform={`translate(${label.at})${label.turn ? " rotate(-90)" : ""}`}>
            {label.lines.map((line, j) => <tspan key={j} x="0" y={j * 22}>{inToken(line, story)}</tspan>)}
          </text>
        ))}
        {(Object.entries(c.boxes) as [Spot, Box][]).map(box)}
        {failed.map((move, i) => {
          const path = walk(c, move.legs), [x, y] = path.at(path.total / 2);
          return (
            <g key={i} className="lv-cross" data-stopped transform={`translate(${x} ${y})`}>
              <g className="lv-failed">
                <circle r="17" />
                <path d="M-7-7l14 14m0-14l-14 14" />
                <text x={view.phone ? -58 : 0} y={view.phone ? 10 : 46} textAnchor="middle">Failed</text>
              </g>
            </g>
          );
        })}
        <g key={`tokens-${scene}`} aria-hidden>
          {moves.map((move, i) => <Token key={i} move={move} phone={view.phone} />)}
        </g>
        {/* Without motion only the payment that failed stays on its arrow. */}
        {quiet && moves.map((move, i) => move.stops && (
          <g key={`${scene}-${i}`} className="lv-rest" transform={`translate(${walk(c, move.legs).at(middle(c, move))})`} data-stopped><Token move={move} phone={view.phone} /></g>
        ))}
      </svg>
    </div>
  );
});
