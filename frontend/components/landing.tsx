"use client";
import { EnterApp } from "@/components/account/cta";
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
  ["/demo", "Disputes"],
  ["/test-qr", "Make an example QR"],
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
        <Link href="/test-qr">Example QR</Link>
      </nav>
      <EnterApp className="btn ink small" />
      <button className="site-menu" aria-haspopup="dialog" aria-label="Menu" onClick={() => menu.current?.showModal()}><i /><i /></button>
      <dialog ref={menu} className="sheet site-sheet" aria-label="Menu" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
        <p className="site-sheet-label mono">On this page</p>
        <nav aria-label="On this page">{SECTION_LINKS.map(([id, name]) => <a key={id} href={`#${id}`} onClick={close}>{name}<Icon name="go" /></a>)}</nav>
        <p className="site-sheet-label mono">App routes</p>
        <nav aria-label="App routes">{APP_LINKS.map(([href, name]) => <Link key={href} href={href} onClick={close}>{name}<Icon name="out" /></Link>)}</nav>
        <EnterApp className="btn go" onClick={close} />
        <button className="btn line" onClick={close}>Close</button>
      </dialog>
    </header>
  );
}

/** The words between asterisks carry the colour. */
const ASKED: [string, ReactNode][] = [
  ["Which *tokens* can I use?", LIVE
    ? BOOKED
      ? "tUSD on Optimism Sepolia for shop payments, and USDC on Arbitrum Sepolia for bookings. Refunds come back in the token you paid with."
      : "tUSD on Optimism Sepolia. Refunds come back as tUSD."
    : "tUSD for shop payments and USDC for bookings. The wallet also displays conversions from USDT, DAI and ETH to tUSD."],
  ["What does it *cost*?", LIVE
    ? "0.4% inside the exchange rate you see, plus a network fee paid in ETH. The rate follows the market."
    : "Checkout uses a fixed exchange rate and shows the fee in ETH."],
  ["Is there a *limit*?", `Yes. 5 tUSD for each shop payment, about ${LIVE ? 165 : 162} baht, and 5 USDC for each booking.`],
  ["How do *refunds* work?", LIVE
    ? "For a shop payment, you can claim a refund from the contract one minute after paying if processing has yet to start, or ten minutes after it starts if settlement is still pending."
    : "For a shop payment, the refund option appears a few seconds after a payout fails."],
  ["What happens to my *photos*?", "Your passport photo and selfie stay on your device and are wiped when you finish."],
  ["What if my *booking* goes wrong?", <>{BOOKED
    ? "Report it within 24 hours of the start time. Our contract holds the USDC, and a Kleros court decides who gets it. The court fee is 0.00081 ETH, even if you win."
    : "Open the booking and select Report a problem. Our contract can hold USDC until a service happens, and a Kleros court decides who gets it."} You can review four rulings and the corresponding transactions. <Link href="/demo">See the disputes</Link></>],
  ["Do I need a Thai *bank account*?", LIVE
    ? "No. You need your own wallet. The bridge turns free Sepolia ETH into tUSD, and you keep a little ETH on Optimism Sepolia for fees." + (BOOKED ? " Bookings take USDC and a little ETH on Arbitrum Sepolia, both from public faucets." : "")
    : BOOKED
    ? "No. Booking needs your own wallet with USDC and a little ETH on Arbitrum Sepolia. For QR payments, you can open a wallet in Soi."
    : "No. You can open a wallet in Soi."],
];
export const Questions = () => (
  <Reveal className="asked">
    {ASKED.map(([q, a]) => {
      const [before, key, after] = q.split("*");
      return <details key={q} name="asked"><summary><h3>{before}<em>{key}</em>{after}</h3><Icon name="plus" /></summary><p>{a}</p></details>;
    })}
    <p className="asked-more"><Link href="/test-qr">Make an example QR</Link> to try checkout.</p>
  </Reveal>
);
