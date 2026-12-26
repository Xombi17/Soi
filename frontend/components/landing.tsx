"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon, Logo, type IconName } from "@/components/soi";
import { TokenCoin } from "@/components/token";
import { QUICKPAY } from "@/lib/flags";
import { baht, satangToUsdcMicro, usdc } from "@/lib/money";
import { payLabel, TOKEN_IDS, type TokenId } from "@/lib/tokens";

const LIVE = QUICKPAY === "live";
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
  const [token, setToken] = useState<TokenId>(LIVE ? "USDC" : "ETH");
  const satang = BigInt(thing) * 100n;
  const micro = satangToUsdcMicro(satang);
  return (
    <div className="try">
      <Pick<typeof thing> label="You are buying" name="thing" options={THINGS} value={thing} onChange={setThing} />
      {!LIVE && <Pick<TokenId> label="You hold" name="token" options={TOKEN_IDS.map((id) => [id, id] as const)} value={token} onChange={setToken} />}
      <div className="try-answer" aria-live="polite">
        <p>The shop asks for <b>฿{baht(satang, true)}</b>. You pay</p>
        <p className="try-amount pop" key={token + thing}><TokenCoin id={token} />{payLabel(micro, token)}</p>
        <p>{token === "USDC" ? "No swap needed." : `Swapped to ${usdc(micro)} USDC as you pay (simulated).`} Sample prices.</p>
      </div>
    </div>
  );
}

/** The words between asterisks carry the colour. */
const ASKED: [string, ReactNode][] = [
  ["Can I use it in a *real shop* today?", "No. This is a hackathon prototype without a payment licence, so payouts to shops are simulated and every receipt says so."],
  ["Which *tokens* can I use?", LIVE
    ? "USDC, on Optimism Sepolia, a test network. It is the only token our contracts hold, so there is nothing to pick. Refunds come back as USDC."
    : "USDC. It is the only token our contracts hold. The demo also lets you pick USDT, DAI or ETH, but that swap to USDC is simulated. Refunds come back as USDC."],
  ["What does it *cost*?", LIVE
    ? "0.4% inside the exchange rate you see, plus a network fee paid in ETH. The rate follows the market. On the test network both are test money with no value."
    : "The plan is 0.4% inside the exchange rate you see, plus a network fee paid in ETH, usually under one baht. The demo uses a fixed sample rate."],
  ["Is there a *limit*?", `Yes. 5 USDC for each payment, about ${LIVE ? 165 : 162} baht. It is deliberately low while this is a prototype.`],
  ["What if the shop *never gets paid*?", LIVE
    ? "The contract holds your test USDC until the payout is done. You can take it back without asking us: one minute after paying if the payout has not started, or ten minutes after it starts if it does not finish."
    : "The contract holds your USDC until the payout is done. If ten minutes pass without one, you can take the money back without asking us. The demo shortens the wait to a few seconds."],
  ["What if my *booking* goes wrong?", "Report it within 24 hours of the start time. Independent Kleros jurors read both sides and decide who gets the money. Reporting costs a court fee of 0.00081 ETH, and you pay it even if you win." + (LIVE ? " Booking is still a demo on made-up money, so nothing is charged for now." : "")],
  ["Do I need a Thai *bank account*?", LIVE
    ? "No. You need a wallet with test USDC in it, and a little test ETH for fees. Both are free from public faucets and have no value."
    : "No. You need a wallet with USDC in it, and a little ETH for fees. In the demo, the wallet and its balances are made up for you."],
];
export const Questions = () => (
  <div className="asked">
    {ASKED.map(([q, a]) => {
      const [before, key, after] = q.split("*");
      return <details key={q} name="asked"><summary><h3>{before}<em>{key}</em>{after}</h3><Icon name="plus" /></summary><p>{a}</p></details>;
    })}
    <p className="asked-more">Rather see it? <Link href="/test-qr">Make a test QR</Link> and pay it.</p>
  </div>
);

export const Facts = ({ title, icon, items }: { title: string; icon: IconName; items: string[] }) => (
  <div className="facts"><h3>{title}</h3><ul>{items.map((x) => <li key={x}><Icon name={icon} />{x}</li>)}</ul></div>
);
