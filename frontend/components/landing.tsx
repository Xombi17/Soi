"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Reveal } from "@/components/motion";
import { Icon, Logo } from "@/components/soi";
import { BOOKING, QUICKPAY } from "@/lib/flags";

const LIVE = QUICKPAY === "live";
const BOOKED = BOOKING === "live";

const SECTION_LINKS = [
  ["features", "Features"],
  ["how", "How it works"],
  ["modes", "Two modes"],
  ["faq", "FAQ"],
] as const;

const APP_LINKS = [
  ["/wallet", "Wallet"],
  ["/scan", "Scan to pay"],
  ["/bookings", "Bookings"],
  ["/test-qr", "Make a test QR"],
] as const;

/** Stays at the top. The underline follows the section being read; small screens get the sections and app routes in a sheet. */
export function SiteBar() {
  const [here, setHere] = useState<string>();
  const menu = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const ids = SECTION_LINKS.map(([id]) => id);
    let frame = 0;
    const update = () => {
      frame = 0;
      const probe = window.innerHeight * 0.35;
      let active: string | undefined;
      for (const id of ids) {
        const el = document.getElementById(id);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.top <= probe && r.bottom >= probe) { active = id; break; }
      }
      setHere(active);
    };
    const ask = () => { frame ||= requestAnimationFrame(update); };
    update();
    addEventListener("scroll", ask, { passive: true });
    addEventListener("resize", ask);
    return () => { removeEventListener("scroll", ask); removeEventListener("resize", ask); cancelAnimationFrame(frame); };
  }, []);
  const close = () => menu.current?.close();
  return (
    <header className="site-bar">
      <a href="#top" aria-label="Soi, back to the top"><Logo /></a>
      <nav aria-label="Main">
        {SECTION_LINKS.map(([id, name]) => (
          <a key={id} href={`#${id}`} aria-current={here === id ? "true" : undefined}>{name}</a>
        ))}
        <Link href="/test-qr">Test QR</Link>
      </nav>
      <Link className="btn ink small" href={LIVE && BOOKED ? "/demo" : "/wallet"}>{LIVE && BOOKED ? "View transactions" : "Open wallet"} <Icon name="out" /></Link>
      <button className="site-menu" aria-haspopup="dialog" aria-label="Menu" onClick={() => menu.current?.showModal()}><i /><i /></button>
      <dialog ref={menu} className="sheet site-sheet" aria-label="Menu" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
        <p className="site-sheet-label mono">On this page</p>
        <nav aria-label="On this page">{SECTION_LINKS.map(([id, name]) => <a key={id} href={`#${id}`} onClick={close}>{name}<Icon name="go" /></a>)}</nav>
        <p className="site-sheet-label mono">App routes</p>
        <nav aria-label="App routes">{APP_LINKS.map(([href, name]) => <Link key={href} href={href} onClick={close}>{name}<Icon name="out" /></Link>)}</nav>
        <Link className="btn go" href={LIVE && BOOKED ? "/demo" : "/wallet"} onClick={close}>{LIVE && BOOKED ? "View transactions" : "Open wallet"} <Icon name="out" /></Link>
        <button className="btn line" onClick={close}>Close</button>
      </dialog>
    </header>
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
  ["Why do you *check travellers*?", "Thailand's TouristDigiPay sandbox lets licensed partners turn a tourist's digital money into baht after checking who they are. In Soi your passport photo and selfie stay on your device and are wiped when you finish, and the check itself is simulated."],
  ["What if my *booking* goes wrong?", "Report it within 24 hours of the start time. A Kleros court decides who gets the money. Reporting costs a court fee of 0.00081 ETH, and you pay it even if you win." + (BOOKED ? " Booking runs on Arbitrum Sepolia with test USDC. On this test network, one AI juror has cast every vote in our disputes so far." : LIVE ? " Booking is still a demo on made-up money, so nothing is charged for now." : "")],
  ["Do I need a Thai *bank account*?", LIVE
    ? "No. You need a wallet with test USDC in it, and a little test ETH for fees. Both are free from public faucets and have no value."
    : BOOKED
    ? "No. Booking needs your own wallet with test USDC and a little test ETH, both free from public faucets. Paying a QR is a demo, with a wallet and balances made up for you."
    : "No. You need a wallet with USDC in it, and a little ETH for fees. In the demo, the wallet and its balances are made up for you."],
];
export const Questions = () => (
  <Reveal className="asked">
    {ASKED.map(([q, a]) => {
      const [before, key, after] = q.split("*");
      return <details key={q} name="asked"><summary><h3>{before}<em>{key}</em>{after}</h3><Icon name="plus" /></summary><p>{a}</p></details>;
    })}
    <p className="asked-more">Rather see it? <Link href="/test-qr">Make a test QR</Link> and pay it.</p>
  </Reveal>
);
