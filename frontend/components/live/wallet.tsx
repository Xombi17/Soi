"use client";
import Link from "next/link";
import { useEffect } from "react";
import art from "@/art/wallet.webp";
import { ConnectButton, shortAddress, useWallet } from "@/components/live/connect";
import { Copy } from "@/components/live/copy";
import { Unfinished } from "@/components/live/unfinished";
import { Art, Bar, Dot, Icon, Note, Screen } from "@/components/soi";
import type { Payment, PaymentStatus } from "@/lib/live/payments";
import { usePayments } from "@/lib/live/use-payments";
import { baht, usdc } from "@/lib/money";
import { format } from "@/lib/tokens";

const STATUS: Record<PaymentStatus, string> = {
  quoted: "Not confirmed yet",
  paid: "Paid, payout not started",
  processing: "Payout in progress",
  settled: "Settled, payout simulated",
  refunded: "Refunded to your wallet",
  expired: "Price ran out",
};

export function LiveWallet() {
  const { ready, address, rightChain, usdc: held, eth, failed, refresh, switchChain, disconnect } = useWallet();
  const payments = usePayments();

  useEffect(() => {
    const shown = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  }, [refresh]);

  return (
    <Screen className="home">
      <Bar here="wallet" />
      <main>
        <section className="home-lead"><h1>Your wallet<Dot /></h1><Art src={art} first sizes="(min-width: 56rem) min(46vw, 36rem), min(90vw, 27rem)" /></section>
        <section className="home-body">
          <Unfinished />
          {!ready ? <p role="status">Checking your wallet…</p> : !address ? (
            <div className="balance"><p><b>Not connected</b><span>Your money stays in your own wallet.</span></p><ConnectButton className="btn ink small">Connect</ConnectButton></div>
          ) : (
            <>
              {!rightChain && (
                <>
                  <Note icon="network" loud>Your wallet is on another network. Switch to Optimism Sepolia, a test network.</Note>
                  <button className="btn ink wide" onClick={() => void switchChain()}>Switch network</button>
                </>
              )}
              <div className="balance">
                <p><b>{held === undefined ? "…" : format(held, "USDC")} USDC</b><span>{eth === undefined ? "…" : format(eth, "ETH")} ETH for fees</span><span>Test money on Optimism Sepolia, with no value.</span></p>
              </div>
              {failed && <><Note icon="alert">Could not read your balances.</Note><button className="btn line small" onClick={() => void refresh()}>Check again</button></>}
              <p className="mono" title={address}>{shortAddress(address)}</p>
              <div className="pair">
                <Copy text={address} label="Copy address" />
                <button className="btn line small" onClick={disconnect}>Disconnect</button>
              </div>
            </>
          )}
          <Link className="btn paper wide" href="/top-up">Get test funds <Icon name="plus" /></Link>
          <nav className="tiles" aria-label="Pay or book">
            <Link href="/scan"><Icon name="scan" />Scan QR</Link>
            <Link href="/bookings" data-warm><Icon name="calendar" />Protected Booking</Link>
          </nav>
          <h2>Activity</h2>
          {payments.length === 0 ? <p className="empty">Nothing yet. No shop nearby? <Link href="/test-qr">Make a test QR</Link> and pay it.</p> : (
            <ul className="activity">{payments.map((p) => <Row key={p.orderId} payment={p} />)}</ul>
          )}
        </section>
      </main>
    </Screen>
  );
}

function Row({ payment: { orderId, status, satang, usdc: micro } }: { payment: Payment }) {
  const href = status === "settled" ? `/receipt?order=${orderId}` : status === "refunded" || status === "expired" ? null : `/pay?order=${orderId}`;
  const inside = (
    <>
      <i aria-hidden><Icon name="qr" /></i>
      <p><b>Demo shop</b><span>{STATUS[status]}</span></p>
      <p><b>฿{baht(satang)}</b><span>{usdc(micro)} USDC</span></p>
    </>
  );
  // The link takes over the row's layout, which `.activity li` sets for its own children.
  return <li>{href ? <Link href={href} style={{ display: "flex", flex: 1, alignItems: "center", gap: "0.875rem", textDecoration: "none" }}>{inside}</Link> : inside}</li>;
}
