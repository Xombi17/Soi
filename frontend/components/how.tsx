"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Reveal } from "@/components/motion";
import { Dot, Icon, Note, Rows } from "@/components/soi";
import { TokenCoin } from "@/components/token";
import { BOOKING, QUICKPAY } from "@/lib/flags";
import { LIVE_RATE_SATANG_PER_USDC } from "@/lib/config";
import { baht, samplePrice } from "@/lib/money";
import { payLabel, TOKEN_IDS } from "@/lib/tokens";

const LIVE = QUICKPAY === "live";
const BOOKED = BOOKING === "live";

/** A story's delay, read by the CSS. */
const at_ = (s: number) => ({ "--d": `${s}s` }) as CSSProperties;
const Done = ({ children }: { children: ReactNode }) => <span className="btn small how-done" style={at_(1.7)}><Icon name="check" />{children}</span>;

const STEPS: { title: string; text: string; screen: ReactNode }[] = [
  {
    title: "Connect your wallet", text: "Open Soi in your browser and connect the wallet you already use. Your money stays in it, and we ask before each payment.",
    screen: <><h3>Your wallet<Dot /></h3><div className="how-panel how-tokens">{(LIVE ? (["USDC", "ETH"] as const) : TOKEN_IDS).map((id, i) => <p className="how-token" key={id} style={at_(0.3 + i * 0.14)}><TokenCoin id={id} /><b>{id}</b></p>)}</div><div className="how-swap"><span className="btn paper how-press" style={at_(1.1)}>Connect</span><Done>Connected</Done></div></>,
  },
  {
    title: "Add money if you need to", text: LIVE
      ? "Get free test USDC and a little test ETH for the network fee from public faucets. Test money has no value."
      : "Move USDC or ETH over from another network, such as Base. Include a little ETH for the network fee, usually under one baht.",
    screen: LIVE
      ? <><h3>Get test funds<Dot /></h3><p className="how-field how-amount"><span>Test USDC</span><b><i className="how-type" style={at_(0.35)}>1</i><i className="how-type" style={at_(0.55)}>0</i></b></p><p className="how-field how-from"><span>From</span><b>A public faucet</b></p><div className="how-up" style={at_(1.7)}><Note icon="network">On <b>Optimism Sepolia</b>, a test network.</Note></div><span className="btn ink">Copy address</span></>
      : <><h3>Top up<Dot /></h3><p className="how-field how-amount"><span>Add, in USD</span><b><i className="how-type" style={at_(0.35)}>1</i><i className="how-type" style={at_(0.55)}>0</i></b></p><p className="how-field how-from"><span>From</span><b>USDC on Base</b></p><div className="how-route"><span>Base</span><i><span className="how-travel" style={at_(0.8)}><TokenCoin id="USDC" /></span></i><span>Optimism</span></div><div className="how-up" style={at_(1.7)}><Note icon="network">You get about <b>8.00 USDC on Optimism</b>, plus the ETH.</Note></div><span className="btn ink">Add 10.00 USD</span></>,
  },
  {
    title: "Scan or book", text: "Point your camera at the shop's QR, or upload a picture of it. You can also book a class, a tour or a scooter." + (BOOKED ? " Booking runs on Arbitrum Sepolia with test USDC, and Kleros handles disputes." : LIVE ? " Bookings use practice funds." : ""),
    screen: <><h3>Scan a PromptPay QR</h3><div className="how-finder"><Icon name="qr" /><i className="finder-corners how-corners" /><span className="how-sweep" /><b className="how-ticket">฿60.00</b></div></>,
  },
  {
    title: "Check, then confirm", text: LIVE
      ? "See the baht, the USDC and the rate first. If the payout does not finish, you can take the money back."
      : "See the baht, the USDC, the rate and the network fee first. If the shop is not paid, you can take the money back.",
    screen: <><p className="how-price how-up" style={at_(0.25)}>฿60.00</p><p className="how-pay how-up" style={at_(0.35)}>{payLabel(samplePrice(6000n, LIVE), "USDC")}</p><div className="how-panel how-bill"><Rows rows={LIVE ? [["rate", "Market rate", baht(LIVE_RATE_SATANG_PER_USDC)], ["fee", "Our fee", "0.4%, in the price"], ["network", "Network fee", "in test ETH"]] : [["rate", "Rate", "32.40"], ["fee", "Network fee", "about ฿0.32"], ["wallet", "Total", "฿60.32"]]} /></div><div className="how-swap"><span className="btn go how-press" style={at_(1.2)}>{LIVE ? "Pay" : "Confirm"} <Icon name="go" /></span><Done>{LIVE ? "Sent on testnet" : "Practice payment confirmed"}</Done></div></>,
  },
];

/** Without scripts nothing can step, so the four texts are listed and the section takes its own height. */
const NO_SCRIPT = `
.how .how-flow { height: auto; }
.how .how-stage { position: static; display: grid; grid-template: auto / minmax(0, 1fr); gap: var(--s5); height: auto; padding-top: 6rem; }
.how .how-count { display: none; }
.how .how-texts { gap: var(--s4); }
.how .how-texts li { grid-area: auto; opacity: 1; transform: none; }
.how .how-device { height: 34rem; }
`;

const clamp = (n: number) => Math.max(0, Math.min(1, n));

export function HowTabs() {
  const [at, setAt] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    const stage = el?.querySelector<HTMLElement>(".how-stage");
    const device = el?.querySelector<HTMLElement>(".how-device");
    const fill = el?.querySelector<HTMLElement>(".how-line i");
    if (!el || !stage || !device || !fill) return;
    let frame = 0;
    let step = 0;
    const draw = () => {
      frame = 0;
      const box = el.getBoundingClientRect();
      const p = clamp(-box.top / (box.height - stage.offsetHeight));
      fill.style.transform = `scaleX(${p.toFixed(4)})`;
      const i = Math.min(STEPS.length - 1, Math.floor(p * STEPS.length));
      if (i !== step) setAt((step = i));
    };
    const ask = () => { frame ||= requestAnimationFrame(draw); };
    const stop = () => { removeEventListener("scroll", ask); removeEventListener("resize", ask); };
    // Listens only while it is near the screen. One last draw on the way out settles the first or last step.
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
    seen.observe(device);
    return () => { near.disconnect(); seen.disconnect(); stop(); cancelAnimationFrame(frame); delete el.dataset.play; };
  }, []);

  const state = (i: number) => (i === at ? "now" : i < at ? "after" : "before");

  return (
    <div className="how-flow" ref={root} style={{ "--at": at } as CSSProperties}>
      <noscript><style>{NO_SCRIPT}</style></noscript>
      <div className="how-stage">
        <div className="how-words">
          <Reveal><h2 data-scan>How it works<Dot /></h2></Reveal>
          <p className="how-count" aria-hidden>
            <span className="how-num"><span>{STEPS.map((_, i) => <b key={i}>{i + 1}</b>)}</span></span>
            <span className="how-line"><i /></span>
            <b>{STEPS.length}</b>
          </p>
          <ol className="how-texts">
            {STEPS.map((s, i) => <li key={s.title} data-state={state(i)}><h3>{s.title}</h3><p>{s.text}</p></li>)}
          </ol>
        </div>
        <Reveal className="how-device" aria-hidden inert>
          <div className="how-phone">
            <i className="how-notch" />
            <div className="how-screens">
              <div className="how-strip">
                {STEPS.map((s, i) => <div className="how-screen" key={s.title} data-state={state(i)}>{s.screen}</div>)}
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </div>
  );
}
