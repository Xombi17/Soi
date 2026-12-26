"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Dot, Icon, Note, Rows } from "@/components/soi";
import { TokenCoin } from "@/components/token";
import { satangToUsdcMicro } from "@/lib/money";
import { payLabel, TOKEN_IDS } from "@/lib/tokens";

/** A story's delay, read by the CSS. */
const at_ = (s: number) => ({ "--d": `${s}s` }) as CSSProperties;
const Done = ({ children }: { children: ReactNode }) => <span className="btn small how-done" style={at_(1.7)}><Icon name="check" />{children}</span>;

const CHAPTERS: { tab: string; title: string; steps: [string, string][]; dark?: true; screen: ReactNode }[] = [
  {
    tab: "Connect", title: "Connect your wallet",
    steps: [["Open Soi in your browser", "There is no app to install and no account to make."], ["Connect the wallet you already use", "Your money stays in it. We only ask before each payment."]],
    screen: <><h3>Your wallet<Dot /></h3><div>{TOKEN_IDS.map((id, i) => <p className="how-token" key={id} style={at_(0.3 + i * 0.14)}><TokenCoin id={id} /><b>{id}</b></p>)}</div><div className="how-swap"><span className="btn ink small how-press" style={at_(1.1)}>Connect</span><Done>Connected</Done></div></>,
  },
  {
    tab: "Top up", title: "Add money if you need to",
    steps: [["Choose where it comes from", "Move USDC or ETH from another network, such as Base."], ["Include a little ETH", "Optimism charges its network fee in ETH, usually under one baht."]],
    screen: <><h3>Top up<Dot /></h3><p className="how-field"><span>Add, in USD</span><b><i className="how-type" style={at_(0.35)}>1</i><i className="how-type" style={at_(0.55)}>0</i></b></p><p className="how-field"><span>From</span><b>USDC on Base</b></p><div className="how-route"><span>Base</span><i><span className="how-travel" style={at_(0.8)}><TokenCoin id="USDC" /></span></i><span>Optimism</span></div><div className="how-up" style={at_(1.7)}><Note icon="network">You get about <b>8.00 USDC on Optimism</b>, plus the ETH.</Note></div><span className="btn go small">Add 10.00 USD</span></>,
  },
  {
    tab: "Scan", title: "Scan or book", dark: true,
    steps: [["Point your camera at the shop's QR", "Or upload a picture of it. Soi reads the baht amount."], ["Or pick a local experience", "Classes, tours and scooters are held until they happen."]],
    screen: <><h3>Scan a PromptPay QR</h3><div className="how-finder"><Icon name="qr" /><i className="finder-corners how-corners" /><span className="how-sweep" /><b className="how-ticket">฿60.00</b></div></>,
  },
  {
    tab: "Pay", title: "Check, then confirm",
    steps: [["See the whole price first", "Baht, your token, the rate and the network fee, held for two minutes."], ["Confirm in your wallet", "Nothing moves until you do. If the shop is not paid, you can take the money back."]],
    screen: <><p className="how-price how-up" style={at_(0.25)}>฿60.00</p><p className="how-up" style={at_(0.35)}>{payLabel(satangToUsdcMicro(6000n), "ETH")}</p><Rows rows={[["rate", "Rate", "32.40"], ["fee", "Network fee", "about ฿0.32"], ["wallet", "Total", "฿60.32"]]} /><div className="how-swap"><span className="btn go small how-press" style={at_(1.2)}>Confirm <Icon name="go" /></span><Done>Simulated confirmation</Done></div></>,
  },
];

const clamp = (n: number) => Math.max(0, Math.min(1, n));

export function HowTabs() {
  const [at, setAt] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    const stage = el?.querySelector<HTMLElement>(".how-stage");
    const phone = el?.querySelector<HTMLElement>(".how-phone");
    const list = el?.querySelector<HTMLElement>(".how-list");
    if (!el || !stage || !phone || !list) return;
    const steps = [...list.children] as HTMLElement[];
    const wide = matchMedia("(min-width: 56rem)");
    let frame = 0;
    const draw = () => {
      frame = 0;
      // The reading line: level with the phone on wide screens, below it on narrow ones.
      const top = parseFloat(getComputedStyle(stage).top) || 0;
      const foot = top + stage.offsetHeight;
      const line = wide.matches ? (top + foot) / 2 : (foot + innerHeight) / 2;
      const boxes = steps.map((s) => s.getBoundingClientRect());
      const i = Math.max(0, boxes.findLastIndex((b) => b.top <= line));
      const from = list.getBoundingClientRect().top;
      const nodes = steps.map((s) => {
        const b = s.querySelector(".how-node")!.getBoundingClientRect();
        return b.top + b.height / 2 - from;
      });
      const last = nodes.length - 1;
      const t = i < last ? clamp((line - boxes[i].top) / (boxes[i + 1].top - boxes[i].top)) : 0;
      const y = nodes[i] + t * ((nodes[i + 1] ?? nodes[i]) - nodes[i]);
      el.style.setProperty("--rail-top", `${nodes[0]}px`);
      el.style.setProperty("--rail", `${nodes[last] - nodes[0]}px`);
      el.style.setProperty("--fill", clamp((y - nodes[0]) / (nodes[last] - nodes[0])).toFixed(4));
      el.style.setProperty("--p", clamp((line - boxes[0].top) / (boxes[last].bottom - boxes[0].top)).toFixed(4));
      setAt(i);
    };
    const ask = () => { frame ||= requestAnimationFrame(draw); };
    const stop = () => { removeEventListener("scroll", ask); removeEventListener("resize", ask); };
    // Listens only while it is near the screen. One last draw on the way out settles the first or last chapter.
    const near = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { addEventListener("scroll", ask, { passive: true }); addEventListener("resize", ask); } else stop();
      ask();
    }, { rootMargin: "20% 0px" });
    // The stories wait until the phone can be seen.
    const seen = new IntersectionObserver(([e]) => {
      if (e.intersectionRatio >= 0.5) el.dataset.play = "";
      else if (!e.isIntersecting) delete el.dataset.play;
    }, { threshold: [0, 0.5] });
    near.observe(el);
    seen.observe(phone);
    el.dataset.live = "";
    return () => { near.disconnect(); seen.disconnect(); stop(); cancelAnimationFrame(frame); delete el.dataset.live; delete el.dataset.play; };
  }, []);

  return (
    <div className="how-flow" ref={root}>
      <div className="how-stage" aria-hidden inert>
        <div className="how-phone">
          <div className="how-screens">
            {CHAPTERS.map((c, i) => <div className="how-screen" key={c.tab} data-dark={c.dark} data-state={i === at ? "now" : i < at ? "after" : "before"}>{c.screen}</div>)}
          </div>
        </div>
      </div>
      <div className="how-chapters">
        <div className="how-rail" aria-hidden><i /></div>
        <ol className="how-list">
          {CHAPTERS.map((c, i) => (
            <li className="how-step" id={`how-${i + 1}`} key={c.tab} data-active={i === at || undefined} data-reached={i <= at || undefined}>
              <div className="how-words">
                <a className="how-node" href={`#how-${i + 1}`} aria-label={`Step ${i + 1}: ${c.tab}`} aria-current={i === at ? "step" : undefined}>{i + 1}</a>
                <p className="how-tab">{c.tab}</p>
                <h3>{c.title}</h3>
                <ol>{c.steps.map(([t, d]) => <li key={t}><b>{t}</b><p>{d}</p></li>)}</ol>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
