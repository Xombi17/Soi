"use client";
import { EnterApp } from "@/components/account/cta";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Reveal } from "@/components/motion";
import { Icon, Logo } from "@/components/soi";
import { QUICKPAY } from "@/lib/flags";

const LIVE = QUICKPAY === "live";

const SECTION_LINKS = [
  ["features", "Features"],
  ["how", "How it works"],
  ["modes", "Scan to pay"],
  ["faq", "FAQ"],
] as const;

const APP_LINKS = [
  ["/wallet", "Wallet"],
  ["/scan", "Scan to pay"],
  ["/demo", "Disputes"],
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
  ["Can I use it in a *real shop* today?", "No. Soi supports test payments only. Shops do not receive money."],
  ["Which *tokens* can I use?", LIVE
    ? "tUSD, our test dollar, on Optimism Sepolia. Refunds come back as tUSD."
    : "tUSD. You can also try swapping USDT, DAI or ETH to tUSD using practice funds. Refunds come back as tUSD."],
  ["What does it *cost*?", LIVE
    ? "0.4% inside the exchange rate you see, plus a network fee paid in ETH. The rate follows the market. On the test network both are test money with no value."
    : "Practice checkout uses a fixed exchange rate and shows the fee in ETH."],
  ["Is there a *limit*?", `Yes. 5 tUSD for each payment, about ${LIVE ? 165 : 162} baht.`],
  ["What if the shop *never gets paid*?", LIVE
    ? "The contract holds your tUSD until the payout is done. You can take it back without asking us: one minute after paying if the payout has not started, or ten minutes after it starts if it does not finish."
    : "In practice checkout, you can try claiming a refund a few seconds after a payout fails."],
  ["Why do you *check travellers*?", "Thailand's TouristDigiPay sandbox lets licensed partners turn a tourist's digital money into baht after checking who they are. In Soi your passport photo and selfie stay on your device and are wiped when you finish, and the check itself is simulated."],
  ["What does *Kleros* do here?", <>Our contract can hold USDC until a service happens. If there is a problem, a Kleros court decides who gets it. We took four test bookings to court, and every ruling moved the money. <Link href="/demo">See the disputes</Link></>],
  ["Do I need a Thai *bank account*?", LIVE
    ? "No. You need your own wallet. The bridge turns free Sepolia ETH into tUSD, and you keep a little ETH on Optimism Sepolia for fees. None of it has real value."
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
