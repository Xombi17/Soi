"use client";
import { memo, useEffect, useRef, useState } from "react";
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

/** The newest head, but never faster than it can be read. */
function useSteady(head: bigint | undefined) {
  const [shown, setShown] = useState(head);
  const last = useRef(0);
  useEffect(() => {
    const wait = setTimeout(() => { last.current = Date.now(); setShown(head); }, Math.max(0, last.current + 500 - Date.now()));
    return () => clearTimeout(wait);
  }, [head]);
  return head === undefined ? undefined : shown;
}

type Props = { chain: string; state: FeedState; head?: bigint; inContract?: bigint; blocks: Block[]; wires: Wire[]; price?: Omit<Wire, "id">; sim: boolean };

/** The heartbeat. It moves with every block, so it is kept apart from the stage. */
export const Strip = memo(function Strip({ chain, state, head, inContract, blocks, wires, price, sim }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const last = useRef<{ head: bigint; chain: string; when: number }>(undefined);

  useEffect(() => {
    if (head === undefined) return;
    const was = last.current, when = performance.now();
    last.current = { head, chain, when };
    const el = track.current;
    const newest = el?.lastElementChild as HTMLElement | null;
    if (!el || !newest || !was || was.chain !== chain || head <= was.head || calm()) return;
    const pitch = newest.offsetWidth + parseFloat(getComputedStyle(el).columnGap);
    const by = Math.min(Number(head - was.head), 30);
    // As long as the gap since the last block, so a fast chain flows instead of jerking.
    el.animate([{ transform: `translateX(${by * pitch}px)` }, { transform: "none" }], { duration: Math.min(900, Math.max(120, when - was.when)), easing: "linear" });
    // A block of ours is persimmon already and stays so.
    newest.animate(
      [{ transform: "translateY(-0.5rem)", ...(!newest.dataset.ours && { background: "var(--persimmon)" }) }, { transform: "none" }],
      { duration: 700, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" },
    );
  }, [head, chain]);

  const pushed = useSteady(head);
  const asked = [...wires.slice(-2), ...(price ? [{ ...price, id: -1 }] : [])].sort((a, b) => b.at - a.at).slice(0, 2);
  // Only the socket pushes. While polling the page reads, and after a loss the block is just the last one seen.
  const how = state === "live" ? "pushed" : state === "polling" ? "read  " : "last  ";

  return (
    <aside className="lv-strip" aria-label="What this page is reading" data-state={state}>
      <div className="lv-chain">
        <div><b>{chain}</b> <span>{STATES[state]}</span></div>
        <b className="lv-number">{head !== undefined && <Roll value={head.toLocaleString("en-US")} />}</b>
      </div>
      {sim ? <div className="lv-holds"><b>Real blocks,</b><span>right now</span></div>
        : inContract !== undefined && <div className="lv-holds"><span>In the contract now</span><b><Roll value={usdcText(inContract)} /></b></div>}
      <div className="lv-squares" aria-hidden><div ref={track}>{blocks.map((b) => <i key={String(b.number)} data-ours={b.ours || undefined} />)}</div></div>
      <div className="lv-wires lv-mono">
        {pushed !== undefined && <div key={String(pushed)} data-pushed><b>{how}</b>{`  block ${pushed.toLocaleString("en-US")}`}</div>}
        {asked.map((w) => <div key={w.id} data-ok={w.ok}><b>{w.ok ? "asked " : "failed"}</b>{`  ${said(w)}`}</div>)}
      </div>
    </aside>
  );
});
