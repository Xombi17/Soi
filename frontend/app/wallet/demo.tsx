"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import art from "@/art/wallet.webp";
import { AccountEntry } from "@/components/account/entry";
import { Count } from "@/components/motion";
import { Art, Bar, Dot, Icon, Screen } from "@/components/soi";
import { toast } from "@/components/toast";
import { TokenCoin } from "@/components/token";
import { CheckEntry } from "@/components/verify/entry";
import { baht, usdc } from "@/lib/money";
import { useStore } from "@/lib/store";
import { format, TOKEN_IDS, TOKENS } from "@/lib/tokens";

/** What the wallet showed last, so money moved on another screen counts across on return. */
let lastSeen: bigint | undefined;

export default function DemoWallet() {
  const { wallet, balances, connect, activity } = useStore();
  const held = { ...balances, USDC: wallet.usdcMicro };
  const [shown, setShown] = useState(() => lastSeen ?? wallet.usdcMicro);
  useEffect(() => { lastSeen = wallet.usdcMicro; setShown(wallet.usdcMicro); }, [wallet.usdcMicro]);
  const [joined, setJoined] = useState(false);
  const join = () => { connect(); setJoined(true); toast("Wallet connected", "wallet"); };
  return (
    <Screen className="home">
      <Bar here="wallet" />
      <main>
        <section className="home-lead"><h1>Your wallet<Dot /></h1><Art src={art} first sizes="(min-width: 56rem) min(46vw, 36rem), min(90vw, 27rem)" /></section>
        <section className="home-body">
          {wallet.connected ? (
            <div className={joined ? "balance pop" : "balance"}><p><b><Count value={Number(shown)} show={(n) => format(BigInt(Math.round(n)), "USDC")} /> USDC</b><span>Practice balance</span></p><Link className="btn line small" href="/top-up">Top up <Icon name="plus" /></Link></div>
          ) : (
            <div className="balance"><p><b>Not connected</b><span>Your money stays in your own wallet.</span></p><button className="btn ink small" onClick={join}>Connect</button></div>
          )}
          {wallet.connected && (
            <section className="tk-held" aria-labelledby="held">
              <h2 id="held">Your tokens</h2>
              <ul>
                {TOKEN_IDS.map((id) => <li key={id}><TokenCoin id={id} /><b>{TOKENS[id].name}</b><span className="tk-amount">{format(held[id], id)} {id}</span></li>)}
              </ul>
            </section>
          )}
          <CheckEntry />
          <nav className="tiles" aria-label="Pay or book">
            <Link href="/scan"><Icon name="scan" />Scan QR</Link>
            <Link href="/bookings" data-warm><Icon name="calendar" />Protected Booking</Link>
          </nav>
          <h2>Activity</h2>
          {activity.length === 0 ? <p className="empty">Nothing yet. No shop nearby? <Link href="/test-qr">Make a test QR</Link> and pay it.</p> : (
            <ul className="activity">
              {activity.map((a, i) => (
                <li key={a.id} className={i === 0 ? "pop" : undefined}><i aria-hidden><Icon name={a.icon} /></i><p><b>{a.title}</b><span>{a.note}</span></p>
                  <p><b>{a.paid ? `−${a.paid}` : `${a.micro < 0n ? `−${usdc(-a.micro)}` : `+${usdc(a.micro)}`} USDC`}</b>{a.satang !== undefined && <span>฿{baht(a.satang)}</span>}</p></li>
              ))}
            </ul>
          )}
          <AccountEntry />
        </section>
      </main>
    </Screen>
  );
}
