"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Logo } from "@/components/soi";
import { toast } from "@/components/toast";
import { getPrice } from "@/lib/flow/price";
import { simulateBook, simulatePay, usdcText } from "@/lib/flow/story";
import type { BookOutcome, FlowId, PayOutcome, Price, Step, Story, Wire } from "@/lib/flow/types";
import { useFeed } from "@/lib/flow/use-feed";
import { choiceOf, nextWords } from "@/lib/flow/view";
import { baht } from "@/lib/money";
import { CHOICES, Controls, type Actions } from "./controls";
import { useCalm, usePlayer } from "./player";
import { Stage } from "./stage";
import { Strip } from "./strip";

const FLOWS: [FlowId, string][] = [["pay", "Pay a shop"], ["book", "Book a trip"]];
const CHAINS: Record<FlowId, string> = { pay: "Optimism Sepolia", book: "Arbitrum Sepolia" };

const ENDS: Record<Step["id"], string> = {
  quote: "priced", paid: "paid", processing: "paying out", settled: "settled", refunded: "refunded", offered: "offered",
  accepted: "accepted", released: "host paid", disputed: "disputed", voting: "with the court", appeal: "in appeal", ruled: "decided",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function when(seconds: number) {
  const d = new Date(seconds * 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;
}

/** The same object for the same content, so a new block does not redraw the chart. */
function useSame<T>(value: T, signature: string): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => value, [signature]);
}
const signature = (s?: Story) => (s ? [s.key, s.kind, ...s.steps.map((x) => `${x.id} ${x.tx} ${x.at} ${x.held} ${x.say}`)].join("|") : "");

export function LiveView() {
  const params = useSearchParams();
  const flow: FlowId = params.get("flow") === "book" ? "book" : "pay";
  const choice = choiceOf(flow, params.get("story"));
  const sim = choice !== "live";
  const what = flow === "pay" ? "payment" : "booking";
  const feed = useFeed(flow);
  const still = useCalm();

  const [quote, setQuote] = useState<{ price: Price; wire?: Omit<Wire, "id"> }>();
  const wanted = sim && flow === "pay" && !quote;
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    getPrice(6000n).then((q) => { if (!gone) setQuote(q); });
    return () => { gone = true; };
  }, [wanted]);

  const simulated = useMemo(() => {
    if (!sim) return undefined;
    return flow === "book" ? simulateBook(choice as BookOutcome) : quote && simulatePay(choice as PayOutcome, quote.price);
  }, [sim, flow, choice, quote]);

  const real = feed.stories.filter((s) => s.steps.length).slice(0, 6);
  const [chosen, setChosen] = useState<{ flow: FlowId; key: string }>();
  const [touched, setTouched] = useState(false);
  const [now, setNow] = useState<string>();
  const picked = chosen?.flow === flow ? real.find((s) => s.key === chosen.key) : undefined;
  const shown = sim ? simulated : picked ?? real[0];
  const story = useSame(shown, signature(shown));
  const key = story?.key;
  useEffect(() => { if (!sim && !picked && key) setChosen({ flow, key }); }, [sim, picked, key, flow]);

  const idOf = (k = "") => `${flow}:${choice}:${k}`;
  const player = usePlayer(idOf(key), story?.steps.length ?? 0, still);
  const { at, ended, jump } = player;

  const open = (nextFlow: FlowId, next: string) => {
    if (nextFlow === flow && next === choice) return;
    setTouched(false);
    setNow(undefined);
    window.history.replaceState(null, "", `/live?flow=${nextFlow}&story=${next}`);
  };

  const heard = useRef("");
  useEffect(() => {
    if (!feed.fresh) return;
    const { key: k, step } = feed.fresh;
    const id = `${flow}:${k}:${step}`;
    if (heard.current === id) return;
    heard.current = id;
    if (sim) { toast(`A real ${what} just arrived. Choose “Real ${what}s (live)” to watch it.`, "info"); return; }
    setChosen({ flow, key: k });
    setNow(k);
    jump(step, `${flow}:live:${k}`);
  }, [feed.fresh, flow, sim, what, jump]);

  // Until somebody takes over, the real records play round and round.
  const keys = real.map((s) => s.key).join();
  const [left, setLeft] = useState<number>();
  useEffect(() => {
    if (sim || touched || !ended || !key) return;
    let seconds = 6;
    setLeft(seconds);
    const wait = setInterval(() => {
      if (--seconds) { setLeft(seconds); return; }
      clearInterval(wait);
      const list = keys.split(",");
      const next = list[(list.indexOf(key) + 1) % list.length];
      setNow(undefined);
      setChosen({ flow, key: next });
      jump(0, `${flow}:live:${next}`);
    }, 1000);
    return () => { clearInterval(wait); setLeft(undefined); };
  }, [sim, touched, ended, key, keys, flow, jump]);

  const count = story?.steps.length ?? 0;
  const latest = useRef<Actions>(null);
  latest.current = {
    jump: (i) => { setTouched(true); jump(i); },
    back: () => { setTouched(true); jump(at - 1); },
    next: () => { setTouched(true); jump(Math.min(at + 1, count - 1)); },
    toggle: () => { setTouched(true); player.toggle(); },
    again: () => { setTouched(true); jump(0, idOf(key)); },
    choose: (next) => open(flow, next),
    record: (by) => {
      if (!real.length) return;
      const next = real[(real.findIndex((s) => s.key === key) + by + real.length) % real.length].key;
      setTouched(true);
      setNow(undefined);
      setChosen({ flow, key: next });
      jump(0, idOf(next));
    },
  };
  const actions = useMemo<Actions>(() => ({
    jump: (i) => latest.current!.jump(i),
    back: () => latest.current!.back(),
    next: () => latest.current!.next(),
    toggle: () => latest.current!.toggle(),
    again: () => latest.current!.again(),
    choose: (v) => latest.current!.choose(v),
    record: (by) => latest.current!.record(by),
  }), []);

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      // Some events come from the window or the document, which have no `closest`.
      const on = e.target instanceof Element ? e.target : document.body;
      if (on.closest("input, select, textarea, dialog")) return;
      if (e.key === "ArrowLeft") latest.current!.back();
      else if (e.key === "ArrowRight") latest.current!.next();
      else if (e.key === " " && !on.closest("button, a, summary, [role=button]")) latest.current!.toggle();
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, []);

  const step = story?.steps[at];
  const following = story?.steps[at + 1];
  const say = step?.say
    ?? (sim ? "Getting the price for 60 baht."
      : feed.state === "connecting" ? `Connecting to ${CHAINS[flow]}.`
        : feed.state === "down" ? "Cannot reach the network. The simulation still works."
          : `No real ${what} to show yet.`);
  const stamped = story?.steps.findLast((s) => s.at !== undefined)?.at;
  const last = story?.steps.at(-1);
  const record = !sim && story && last
    ? [`Real ${what} ${real.findIndex((s) => s.key === key) + 1} of ${real.length}`,
      story.satang !== undefined ? `${baht(story.satang, true)} baht` : usdcText(story.usdc), ENDS[last.id], stamped !== undefined ? when(stamped) : undefined].filter(Boolean).join(", ")
    : undefined;
  const fresh = !sim && !!key && now === key;
  const note = left !== undefined ? `Next real ${what} in ${left} s`
    : sim && step?.id === "quote" && quote && !quote.price.real ? "Sample price" : undefined;

  return (
    <main className="lv">
      <h1 className="sr">How the money moves</h1>
      <header className="lv-top">
        <Link href="/" aria-label="Soi home page"><Logo /></Link>
        <nav className="lv-flows" aria-label="What to show">
          {FLOWS.map(([id, name]) => <button key={id} type="button" aria-pressed={flow === id} onClick={() => { if (id !== flow) open(id, choiceOf(id, sim ? null : "live")); }}>{name}</button>)}
        </nav>
        <p className="lv-tag" data-now={fresh || undefined}>{sim ? "Simulation, no money is sent" : fresh ? "Happening now" : `Real test ${what}`}</p>
      </header>

      <div className="lv-choose" role="group" aria-label="Choose a story">
        <b aria-hidden>Choose a story:</b>
        {CHOICES[flow].map(([id, name]) => (
          <button key={id} type="button" aria-pressed={choice === id} data-live={id === "live" || undefined} onClick={() => open(flow, id)}>{name}</button>
        ))}
      </div>

      <Stage story={story} flow={flow} at={at} run={player.run} frozen={player.frozen} still={still} onDone={player.onDone} onBox={actions.jump} />

      <Controls
        flow={flow} step={step} at={at} count={count} say={say} next={following && nextWords(following.id)}
        playing={player.playing} ended={ended} still={still} record={record} many={real.length > 1} note={note}
        offer={!sim && !story && feed.state !== "connecting"} actions={actions}
      />

      <Strip key={flow} chain={CHAINS[flow]} state={feed.state} head={feed.head} inContract={feed.inContract} blocks={feed.blocks} wires={feed.wires} price={quote?.wire} sim={sim} />
    </main>
  );
}
