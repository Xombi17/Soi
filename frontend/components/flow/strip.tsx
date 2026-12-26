"use client";
import { memo, useEffect, useRef } from "react";
import { calm } from "@/components/motion";
import { Roll } from "@/components/mode-morph";
import { usdcText } from "@/lib/flow/story";
import type { Block, FeedState, Wire } from "@/lib/flow/types";

const STATES: Record<FeedState, string> = {
  connecting: "Connecting",
  live: "Live",
  polling: "Live, checking every 5 s",
  stale: "Connection lost, showing the last data",
  down: "Cannot reach the network",
};

const said = (w: Omit<Wire, "id">) => [w.name, w.detail, w.ms === undefined ? undefined : `${Math.round(w.ms)} ms`].filter(Boolean).join(", ");

type Props = { chain: string; state: FeedState; head?: bigint; inContract?: bigint; blocks: Block[]; wires: Wire[]; price?: Omit<Wire, "id">; sim: boolean };

/** The heartbeat, one quiet row. It moves with every block, so it is kept apart from the chart. */
export const Strip = memo(function Strip({ chain, state, head, inContract, blocks, wires, price, sim }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const last = useRef<{ head: bigint; when: number }>(undefined);

  useEffect(() => {
    if (head === undefined) return;
    const was = last.current, when = performance.now();
    last.current = { head, when };
    const el = track.current;
    const newest = el?.lastElementChild as HTMLElement | null;
    if (!el || !newest || !was || head <= was.head || calm()) return;
    const pitch = newest.offsetWidth + parseFloat(getComputedStyle(el).columnGap);
    const by = Math.min(Number(head - was.head), 30);
    // As long as the gap since the last block, so a fast chain flows instead of jerking.
    el.animate([{ transform: `translateX(${by * pitch}px)` }, { transform: "none" }], { duration: Math.min(900, Math.max(120, when - was.when)), easing: "linear" });
  }, [head]);

  const newest = [...wires.slice(-1), ...(price ? [{ ...price, id: -1 }] : [])].sort((a, b) => b.at - a.at)[0];

  return (
    <aside className="lv-strip" aria-label="What this page is reading" data-state={state}>
      <p><b>{chain}</b> <span className="lv-state">{STATES[state]}</span></p>
      <p className="lv-mono lv-head">{head !== undefined && <>block <Roll value={head.toLocaleString("en-US")} /></>}</p>
      <div className="lv-squares" aria-hidden><div ref={track}>{blocks.map((b) => <i key={String(b.number)} data-ours={b.ours || undefined} />)}</div></div>
      {sim ? <p>Real blocks, right now</p> : inContract !== undefined && <p>In the contract now <b>{usdcText(inContract)}</b></p>}
      <p className="lv-mono lv-wire" data-ok={newest?.ok}>{newest && `${newest.ok ? "" : "failed: "}${said(newest)}`}</p>
    </aside>
  );
});
