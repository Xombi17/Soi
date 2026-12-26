"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import art from "@/art/wallet.webp";
import { AccountEntry } from "@/components/account/entry";
import { Count } from "@/components/motion";
import { Art, Bar, Dot, Icon, Screen, Tabs } from "@/components/soi";
import { toast } from "@/components/toast";
import { TokenCoin } from "@/components/token";
import { CheckEntry } from "@/components/verify/entry";
import { DemoRows } from "@/components/demo-rows";
import { InstallEntry } from "@/components/install";
import { PWA } from "@/lib/flags";
import { useStore } from "@/lib/store";
import { format, TOKEN_IDS, TOKENS } from "@/lib/tokens";
import { useOutcome } from "@/lib/verify";

/** What the wallet showed last, so money moved on another screen counts across on return. */
let lastSeen: bigint | undefined;

export default function DemoWallet() {
  const { wallet, balances, connect, activity } = useStore();
  const outcome = useOutcome();
  const held = { ...balances, USDC: wallet.usdcMicro };
  const [shown, setShown] = useState(() => lastSeen ?? wallet.usdcMicro);
  useEffect(() => { lastSeen = wallet.usdcMicro; setShown(wallet.usdcMicro); }, [wallet.usdcMicro]);
  const [joined, setJoined] = useState(false);
  const join = () => { connect(); setJoined(true); toast("Wallet connected", "wallet"); };
  return (
    <Screen className="home">
      <Bar here="wallet" />
      <main>
        <section className="home-lead"><h1>Your wallet<Dot /></h1><Art src={art} first sizes="(min-width: 56rem) min(46vw, 36rem), 11rem" /></section>
        <section className="home-body">
          {wallet.connected ? (
            <div className={joined ? "balance pop" : "balance"}><p><b><Count value={Number(shown)} show={(n) => format(BigInt(Math.round(n)), "USDC")} /> USDC</b><span>Practice balance</span></p><Link className="btn line small" href="/top-up">Top up <Icon name="plus" /></Link></div>
          ) : (
            <div className="balance"><p><b>Not connected</b><span>Your money stays in your own wallet.</span></p><button className="btn ink small" onClick={join}>Connect</button></div>
          )}
          <nav className="tiles" aria-label="Pay or book">
            <Link href="/scan"><Icon name="scan" />Scan QR</Link>
            <Link href="/bookings" data-warm><Icon name="calendar" />Protected Booking</Link>
          </nav>
          <div className="home-head"><h2>Activity</h2><Link href="/activity">See all</Link></div>
          {activity.length === 0 ? <p className="empty">Nothing yet. No shop nearby? <Link href="/test-qr">Make a test QR</Link> and pay it.</p> : <DemoRows list={activity.slice(0, 3)} />}
          {outcome !== undefined && outcome !== "approved" && <CheckEntry />}
          <details className="home-more">
            <summary>Wallet and account</summary>
            <div>
              {wallet.connected && (
                <section className="tk-held" aria-labelledby="held">
                  <h2 id="held">Your tokens</h2>
                  <ul>
                    {TOKEN_IDS.map((id) => <li key={id}><TokenCoin id={id} /><b>{TOKENS[id].name}</b><span className="tk-amount">{format(held[id], id)} {id}</span></li>)}
                  </ul>
                </section>
              )}
              {outcome === "approved" && <CheckEntry />}
              {PWA && <InstallEntry />}
              <AccountEntry />
            </div>
          </details>
        </section>
      </main>
      <Tabs here="wallet" />
    </Screen>
  );
}
