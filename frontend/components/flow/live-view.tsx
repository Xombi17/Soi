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
import { baht } from "@/lib/money";
import { useCalm, usePlayer } from "./player";
import { Stage } from "./stage";
import { StoryRow, type Actions, type Stub } from "./story-row";
import { Strip } from "./strip";

const FLOWS: [FlowId, string][] = [["pay", "Quick Pay"], ["book", "Protected Booking"]];
const CHAINS: Record<FlowId, string> = { pay: "Optimism Sepolia", book: "Arbitrum Sepolia" };
type Mode = "live" | "sim";

const ENDS: Record<Step["id"], string> = {
  quote: "priced", paid: "paid", processing: "paying out", settled: "settled", refunded: "refunded", offered: "offered",
  accepted: "accepted", released: "host paid", disputed: "disputed", voting: "with jurors", appeal: "in appeal", ruled: "decided",
};
const stubText = (s: Story) => `${s.satang !== undefined ? `${baht(s.satang, true)} baht` : usdcText(s.usdc)}, ${ENDS[s.steps.at(-1)!.id]}`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function when(seconds: number) {
  const d = new Date(seconds * 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;
}

/** The same object for the same content, so a new block does not redraw the stage. */
function useSame<T>(value: T, signature: string): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => value, [signature]);
}
const signature = (s?: Story) => (s ? [s.key, s.kind, ...s.steps.map((x) => `${x.id} ${x.tx} ${x.at} ${x.held} ${x.say}`)].join("|") : "");

export function LiveView() {
  const params = useSearchParams();
  const flow: FlowId = params.get("flow") === "book" ? "book" : "pay";
  const mode: Mode = params.get("mode") === "sim" ? "sim" : "live";
  const sim = mode === "sim";
  const feed = useFeed(flow);
  const still = useCalm();

  const [payEnd, setPayEnd] = useState<PayOutcome>("works");
  const [bookEnd, setBookEnd] = useState<BookOutcome>("happens");
  const [quote, setQuote] = useState<{ price: Price; wire?: Omit<Wire, "id"> }>();
  const wanted = sim && flow === "pay" && !quote;
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    getPrice(6000n).then((q) => { if (!gone) setQuote(q); });
    return () => { gone = true; };
  }, [wanted]);

  const simulated = useMemo(() => (flow === "book" ? simulateBook(bookEnd) : quote && simulatePay(payEnd, quote.price)), [flow, bookEnd, payEnd, quote]);

  const real = feed.stories.filter((s) => s.steps.length);
  const [chosen, setChosen] = useState<{ flow: FlowId; key: string }>();
  const [touched, setTouched] = useState(false);
  const [now, setNow] = useState<string>();
  const picked = chosen?.flow === flow ? real.find((s) => s.key === chosen.key) : undefined;
  const shown = sim ? simulated : picked ?? real[0];
  const story = useSame(shown, signature(shown));
  const key = story?.key;
  useEffect(() => { if (!sim && !picked && key) setChosen({ flow, key }); }, [sim, picked, key, flow]);

  const idOf = (k = "") => `${mode}:${flow}:${k}`;
  const player = usePlayer(idOf(key), story?.steps.length ?? 0, still);
  const { at, ended, jump } = player;

  const open = (nextFlow: FlowId, nextMode: Mode) => {
    if (nextFlow === flow && nextMode === mode) return;
    setTouched(false);
    setNow(undefined);
    window.history.replaceState(null, "", `/live?flow=${nextFlow}&mode=${nextMode}`);
  };

  const heard = useRef("");
  useEffect(() => {
    if (!feed.fresh) return;
    const { key: k, step } = feed.fresh;
    const id = `${flow}:${k}:${step}`;
    if (heard.current === id) return;
    heard.current = id;
    if (sim) { toast("A real payment just arrived. Switch to Live to watch it.", "info"); return; }
    setChosen({ flow, key: k });
    setNow(k);
    jump(step, `live:${flow}:${k}`);
  }, [feed.fresh, flow, sim, jump]);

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
      jump(0, `live:${flow}:${next}`);
    }, 1000);
    return () => { clearInterval(wait); setLeft(undefined); };
  }, [sim, touched, ended, key, keys, flow, jump]);

  const latest = useRef<Actions>(null);
  latest.current = {
    jump: (i) => { setTouched(true); jump(i); },
    back: () => { setTouched(true); jump(at - 1); },
    next: () => { setTouched(true); jump(Math.min(at + 1, (story?.steps.length ?? 1) - 1)); },
    toggle: () => { setTouched(true); player.toggle(); },
    outcome: (value) => { if (flow === "pay") setPayEnd(value as PayOutcome); else setBookEnd(value as BookOutcome); },
    pick: (k) => { setTouched(true); setNow(undefined); setChosen({ flow, key: k }); jump(0, idOf(k)); },
    simulate: () => open(flow, "sim"),
  };
  const actions = useMemo<Actions>(() => ({
    jump: (i) => latest.current!.jump(i),
    back: () => latest.current!.back(),
    next: () => latest.current!.next(),
    toggle: () => latest.current!.toggle(),
    outcome: (v) => latest.current!.outcome(v),
    pick: (k) => latest.current!.pick(k),
    simulate: () => latest.current!.simulate(),
  }), []);

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const on = e.target as Element;
      if (on.closest("input, select, textarea, dialog")) return;
      if (e.key === "ArrowLeft") latest.current!.back();
      else if (e.key === "ArrowRight") latest.current!.next();
      else if (e.key === " " && !on.closest("button, a, summary")) latest.current!.toggle();
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, []);

  const stubList: Stub[] = sim ? [] : real.slice(0, 6).map((s) => ({ key: s.key, text: stubText(s) }));
  const stubs = useSame(stubList, stubList.map((s) => s.key + s.text).join("|"));

  const step = story?.steps[at];
  const offer = !sim && !story && feed.state !== "connecting";
  const say = step?.say
    ?? (sim ? "Getting the price for a 60 baht coffee."
      : feed.state === "connecting" ? `Connecting to ${CHAINS[flow]}.`
        : feed.state === "down" ? "Cannot reach the network. The simulation still works."
          : "No real payment to show yet. The simulation shows how it works.");
  const stamped = story?.steps.findLast((s) => s.at !== undefined)?.at;
  const fresh = !sim && !!key && now === key;

  return (
    <main className="lv">
      <h1 className="sr">How the money moves</h1>
      <header className="bar lv-bar">
        <Link href="/" aria-label="Soi home page"><Logo /></Link>
        <nav className="lv-tabs" aria-label="Flow">
          {FLOWS.map(([id, name]) => <button key={id} type="button" aria-pressed={flow === id} onClick={() => open(id, mode)}>{name}</button>)}
        </nav>
        <div className="lv-tabs lv-modes" role="group" aria-label="Mode">
          <button type="button" aria-pressed={!sim} onClick={() => open(flow, "live")}>Live</button>
          <button type="button" aria-pressed={sim} onClick={() => open(flow, "sim")}>Simulation</button>
        </div>
      </header>

      <section className="lv-stage" aria-label="Map of the money">
        <p className="lv-note" data-now={fresh || undefined}>
          {sim ? "Simulation. Nothing is sent."
            : fresh ? <><i aria-hidden />Happening now</>
              : !story ? (feed.state === "connecting" ? "Connecting" : "Nothing to replay")
                : <>Real test {flow === "pay" ? "payment" : "booking"}{stamped !== undefined && `, ${when(stamped)}`} <span>replay</span></>}
        </p>
        <Stage story={story} flow={flow} at={at} run={player.run} frozen={player.frozen} still={still} onDone={player.onDone} />
      </section>

      <StoryRow
        flow={flow} sim={sim} story={story} at={at} say={say} offer={offer}
        priced={sim && flow === "pay" ? quote?.price.real : undefined}
        playing={player.playing} ended={ended} still={still} outcome={flow === "pay" ? payEnd : bookEnd}
        stubs={stubs} current={key} actions={actions}
        wait={left === undefined ? undefined : `Next real ${flow === "pay" ? "payment" : "booking"} in ${left} s`}
      />

      <Strip key={flow} chain={CHAINS[flow]} state={feed.state} head={feed.head} inContract={feed.inContract} blocks={feed.blocks} wires={feed.wires} price={quote?.wire} sim={sim} />
    </main>
  );
}
