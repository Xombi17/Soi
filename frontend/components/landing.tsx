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
  ["Can I use it in a *real shop* today?", "No. Soi supports test payments only. Shops do not receive money."],
  ["Which *tokens* can I use?", LIVE
    ? "USDC, on Optimism Sepolia, a test network. Refunds come back as USDC."
    : "USDC. You can also try swapping USDT, DAI or ETH to USDC using practice funds. Refunds come back as USDC."],
  ["What does it *cost*?", LIVE
    ? "0.4% inside the exchange rate you see, plus a network fee paid in ETH. The rate follows the market. On the test network both are test money with no value."
    : "Practice checkout uses a fixed exchange rate and shows the fee in ETH."],
  ["Is there a *limit*?", `Yes. 5 USDC for each payment, about ${LIVE ? 165 : 162} baht.`],
  ["What if the shop *never gets paid*?", LIVE
    ? "The contract holds your test USDC until the payout is done. You can take it back without asking us: one minute after paying if the payout has not started, or ten minutes after it starts if it does not finish."
    : "In practice checkout, you can try claiming a refund a few seconds after a payout fails."],
  ["Why do you *check travellers*?", "Thailand's TouristDigiPay sandbox lets licensed partners turn a tourist's digital money into baht after checking who they are. In Soi your passport photo and selfie stay on your device and are wiped when you finish, and the check itself is simulated."],
  ["What if my *booking* goes wrong?", BOOKED
    ? "Report it within 24 hours of the start time. A Kleros court decides who gets the test USDC. The court fee is 0.00081 test ETH, even if you win."
    : "Open the booking and select Report a problem to try filing a dispute. No funds leave your wallet."],
  ["Do I need a Thai *bank account*?", LIVE
    ? "No. You need a wallet with test USDC in it, and a little test ETH for fees. Both are free from public faucets and have no value."
    : BOOKED
    ? "No. Booking needs your own wallet with test USDC and a little test ETH, both free from public faucets. For QR payments, Soi provides a practice wallet."
    : "No. Soi provides a practice wallet."],
];
export const Questions = () => (
  <Reveal className="asked">
    {ASKED.map(([q, a]) => {
      const [before, key, after] = q.split("*");
      return <details key={q} name="asked"><summary><h3>{before}<em>{key}</em>{after}</h3><Icon name="plus" /></summary><p>{a}</p></details>;
    })}
    <p className="asked-more"><Link href="/test-qr">Make a test QR</Link> to try checkout.</p>
  </Reveal>
);
