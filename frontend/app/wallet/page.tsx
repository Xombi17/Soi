"use client";
import Link from "next/link";
import art from "@/art/wallet.webp";
import { Art, Bar, Dot, Icon, Screen } from "@/components/soi";
import { TokenCoin } from "@/components/token";
import { baht, usdc } from "@/lib/money";
import { useStore } from "@/lib/store";
import { format, TOKEN_IDS, TOKENS } from "@/lib/tokens";

export default function Wallet() {
  const { wallet, balances, connect, activity } = useStore();
  const held = { ...balances, USDC: wallet.usdcMicro };
  return (
    <Screen className="home">
      <Bar here="wallet" />
      <main>
        <section className="home-lead"><h1>Your wallet<Dot /></h1><Art src={art} first /></section>
        <section className="home-body">
          {wallet.connected ? (
            <div className="balance"><p><b>{usdc(wallet.usdcMicro)} USDC</b><span>Demo balance</span></p><Link className="btn line small" href="/top-up">Top up <Icon name="plus" /></Link></div>
          ) : (
            <div className="balance"><p><b>Not connected</b><span>Your money stays in your own wallet.</span></p><button className="btn ink small" onClick={connect}>Connect</button></div>
          )}
          {wallet.connected && (
            <section className="tk-held" aria-labelledby="held">
              <h2 id="held">Your tokens</h2>
              <ul>
                {TOKEN_IDS.map((id) => <li key={id}><TokenCoin id={id} /><b>{TOKENS[id].name}</b><span className="tk-amount">{format(held[id], id)} {id}</span></li>)}
              </ul>
            </section>
          )}
          <nav className="tiles" aria-label="Pay or book">
            <Link href="/scan"><Icon name="scan" />Scan QR</Link>
            <Link href="/bookings" data-warm><Icon name="calendar" />Protected Booking</Link>
          </nav>
          <h2>Activity</h2>
          {activity.length === 0 ? <p className="empty">Nothing yet. No shop nearby? <Link href="/test-qr">Make a test QR</Link> and pay it.</p> : (
            <ul className="activity">
              {activity.map((a) => (
                <li key={a.id}><i aria-hidden><Icon name={a.icon} /></i><p><b>{a.title}</b><span>{a.note}</span></p>
                  <p><b>{a.paid ? `−${a.paid}` : `${a.micro < 0n ? `−${usdc(-a.micro)}` : `+${usdc(a.micro)}`} USDC`}</b>{a.satang !== undefined && <span>฿{baht(a.satang)}</span>}</p></li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </Screen>
  );
}
