"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Dot, Icon, Logo, Note, Rows, type IconName } from "@/components/soi";
import { TokenCoin } from "@/components/token";
import { baht, satangToUsdcMicro, usdc } from "@/lib/money";
import { payLabel, TOKEN_IDS, type TokenId } from "@/lib/tokens";

const LINKS = [["how", "How it works"], ["quick-pay", "Quick Pay"], ["protected-booking", "Protected Booking"], ["questions", "Questions"]] as const;

/** Stays at the top. The underline follows the section being read; small screens get the same links in a sheet. */
export function SiteBar() {
  const [here, setHere] = useState<string>();
  const menu = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const seen = new IntersectionObserver((es) => {
      for (const e of es) setHere((h) => (e.isIntersecting ? e.target.id : h === e.target.id ? undefined : h));
    }, { rootMargin: "-45% 0px -50% 0px" });
    for (const [id] of LINKS) { const el = document.getElementById(id); if (el) seen.observe(el); }
    return () => seen.disconnect();
  }, []);
  const close = () => menu.current?.close();
  return (
    <header className="site-bar">
      <a href="#top" aria-label="Soi, back to the top"><Logo /></a>
      <nav aria-label="Main">{LINKS.map(([id, name]) => <a key={id} href={`#${id}`} aria-current={here === id ? "true" : undefined}>{name}</a>)}</nav>
      <Link className="btn ink small" href="/wallet">Open demo <Icon name="out" /></Link>
      <button className="site-menu" aria-haspopup="dialog" aria-label="Menu" onClick={() => menu.current?.showModal()}><i /><i /></button>
      <dialog ref={menu} className="sheet site-sheet" aria-label="Menu" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
        <nav aria-label="Main">{LINKS.map(([id, name]) => <a key={id} href={`#${id}`} onClick={close}>{name}<Icon name="go" /></a>)}</nav>
        <Link className="btn go" href="/wallet">Open demo <Icon name="out" /></Link>
        <button className="btn line" onClick={close}>Close</button>
      </dialog>
    </header>
  );
}

/** One choice out of a few, with a marker that slides to it. */
function Pick<T extends string>({ label, name, options, value, onChange }: { label: string; name: string; options: readonly (readonly [T, ReactNode])[]; value: T; onChange(v: T): void }) {
  return (
    <fieldset className="pick">
      <legend>{label}</legend>
      <div style={{ "--n": options.length, "--at": options.findIndex(([v]) => v === value) } as React.CSSProperties}>
        {options.map(([v, words]) => <label key={v}><input type="radio" name={name} checked={v === value} onChange={() => onChange(v)} /><span>{words}</span></label>)}
      </div>
    </fieldset>
  );
}

const THINGS = [["60", "Coffee"], ["95", "Khao soi"], ["150", "Tuk-tuk"]] as const;
export function PriceTry() {
  const [thing, setThing] = useState<(typeof THINGS)[number][0]>("60");
  const [token, setToken] = useState<TokenId>("ETH");
  const satang = BigInt(thing) * 100n;
  const micro = satangToUsdcMicro(satang);
  return (
    <div className="try">
      <Pick<typeof thing> label="You are buying" name="thing" options={THINGS} value={thing} onChange={setThing} />
      <Pick<TokenId> label="You hold" name="token" options={TOKEN_IDS.map((id) => [id, id] as const)} value={token} onChange={setToken} />
      <div className="try-answer" aria-live="polite">
        <p>The shop asks for <b>฿{baht(satang, true)}</b>. You pay</p>
        <p className="try-amount pop" key={token + thing}><TokenCoin id={token} />{payLabel(micro, token)}</p>
        <p>{token === "USDC" ? "No swap needed." : `Swapped to ${usdc(micro)} USDC as you pay.`} Sample prices.</p>
      </div>
    </div>
  );
}

const SCREENS: { tab: string; title: string; steps: [string, string][]; ground?: "ink"; screen: ReactNode }[] = [
  {
    tab: "Connect", title: "Connect your wallet",
    steps: [["Open Soi in your browser", "There is no app to install and no account to make."], ["Connect the wallet you already use", "Your money stays in it. We only ask before each payment."]],
    screen: <><h3>Your wallet<Dot /></h3><div className="ph-tokens">{TOKEN_IDS.map((id) => <p key={id}><TokenCoin id={id} /><b>{id}</b></p>)}</div><span className="btn ink small">Connect</span></>,
  },
  {
    tab: "Top up", title: "Add money if you need to",
    steps: [["Choose where it comes from", "Move USDC or ETH from another network, such as Base."], ["Include a little ETH", "Optimism charges its network fee in ETH, usually under one baht."]],
    screen: <><h3>Top up<Dot /></h3><p className="ph-field"><span>Add, in USD</span><b>10</b></p><p className="ph-field"><span>From</span><b>USDC on Base</b></p><Note icon="network">You get about <b>8.00 USDC on Optimism</b>, plus the ETH.</Note><span className="btn go small">Add 10.00 USD</span></>,
  },
  {
    tab: "Scan", title: "Scan or book", ground: "ink",
    steps: [["Point your camera at the shop's QR", "Or upload a picture of it. Soi reads the baht amount."], ["Or pick a local experience", "Classes, tours and scooters are held until they happen."]],
    screen: <><h3>Scan a PromptPay QR</h3><div className="ph-finder"><Icon name="qr" /><i className="finder-corners" /><i className="scan-line" /></div></>,
  },
  {
    tab: "Pay", title: "Check, then confirm",
    steps: [["See the whole price first", "Baht, your token, the rate and the network fee, held for two minutes."], ["Confirm in your wallet", "Nothing moves until you do. If the shop is not paid, you can take the money back."]],
    screen: <><p className="ph-price">฿60.00</p><p>{payLabel(satangToUsdcMicro(6000n), "ETH")}</p><Rows rows={[["rate", "Rate", "32.40"], ["fee", "Network fee", "about ฿0.32"], ["wallet", "Total", "฿60.32"]]} /><span className="btn go small">Confirm <Icon name="go" /></span></>,
  },
];

export function HowTabs() {
  const [at, setAt] = useState(0);
  const tabs = useRef<HTMLDivElement>(null);
  const move = (e: KeyboardEvent) => {
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: SCREENS.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const i = (next + SCREENS.length) % SCREENS.length;
    setAt(i);
    (tabs.current?.children[i] as HTMLElement).focus();
  };
  const s = SCREENS[at];
  return (
    <div className="steps">
      <div className="steps-tabs" role="tablist" aria-label="Steps" ref={tabs} onKeyDown={move} style={{ "--n": SCREENS.length, "--at": at } as React.CSSProperties}>
        {SCREENS.map((x, i) => <button key={x.tab} role="tab" id={`step-${i}`} aria-controls="step-panel" aria-selected={i === at} tabIndex={i === at ? 0 : -1} onClick={() => setAt(i)}><span>{i + 1}. </span>{x.tab}</button>)}
      </div>
      <div className="steps-panel" role="tabpanel" id="step-panel" aria-labelledby={`step-${at}`} tabIndex={0}>
        <div className="steps-words" key={at}>
          <h3>{s.title}</h3>
          <ol>{s.steps.map(([t, d]) => <li key={t}><b>{t}</b><p>{d}</p></li>)}</ol>
        </div>
        <div className="phone" aria-hidden inert><div className="phone-screen" data-ground={s.ground ?? "paper"} key={at}>{s.screen}</div></div>
      </div>
    </div>
  );
}

const ASKED: [string, ReactNode][] = [
  ["Can I use it in a real shop today?", "No. This is a hackathon prototype without a payment licence, so payouts to shops are simulated and every receipt says so."],
  ["Which tokens can I use?", "The demo has USDC, USDT, DAI and ETH. You pay with the one you hold, and it is swapped to USDC as you pay, because that is what our contracts hold. Refunds come back as USDC."],
  ["What does it cost?", "The plan is 0.4% inside the exchange rate you see, plus a network fee paid in ETH, usually under one baht. The demo uses a fixed sample rate."],
  ["Is there a limit?", "Yes. 5 USDC for each payment, about 162 baht. It is deliberately low while this is a prototype."],
  ["What if the shop never gets paid?", "The contract holds your USDC until the payout is done. If ten minutes pass without one, you can take the money back without asking us. The demo shortens the wait to a few seconds."],
  ["What if my booking goes wrong?", "Report it within 24 hours of the start time. Independent Kleros jurors read both sides and decide who gets the money. Reporting costs a court fee of 0.00081 ETH, and you pay it even if you win."],
  ["Do I need a Thai bank account?", "No. You need a wallet with one of the tokens above in it. In the demo, the wallet and its balances are made up for you."],
];
export const Questions = () => (
  <div className="asked">{ASKED.map(([q, a]) => <details key={q} name="asked"><summary>{q}<Icon name="plus" /></summary><p>{a}</p></details>)}</div>
);

export const Facts = ({ title, icon, items }: { title: string; icon: IconName; items: string[] }) => (
  <div className="facts"><h3>{title}</h3><ul>{items.map((x) => <li key={x}><Icon name={icon} />{x}</li>)}</ul></div>
);
