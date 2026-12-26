"use client";
import Link from "next/link";
import { useEffect } from "react";
import { useConnection } from "wagmi";
import { AccountEntry } from "@/components/account/entry";
import art from "@/art/wallet.webp";
import { ConnectButton, shortAddress, useWallet } from "@/components/live/connect";
import { Copy } from "@/components/live/copy";
import { Unfinished } from "@/components/live/unfinished";
import { Art, Bar, Dot, Icon, Note, Screen } from "@/components/soi";
import { CheckEntry } from "@/components/verify/entry";
import { BOOKING, BRIDGE, QUICKPAY, TUSD_BRIDGE } from "@/lib/flags";
import { BOOKING_CHAIN_ID } from "@/lib/live/booking/chain";
import { CHAIN_ID } from "@/lib/live/chain";
import type { Payment, PaymentStatus } from "@/lib/live/payments";
import { usePayments } from "@/lib/live/use-payments";
import { baht, usdc } from "@/lib/money";
import { format } from "@/lib/tokens";

const STATUS: Record<PaymentStatus, string> = {
  quoted: "Not confirmed yet",
  paid: "Paid, payout not started",
  processing: "Payout in progress",
  settled: "Test payment confirmed",
  refunded: "Refunded to your wallet",
  expired: "Price ran out",
};

const QUICK = QUICKPAY === "live";
const BOOKED = BOOKING === "live";
const NETWORKS: number[] = [...(QUICK ? [CHAIN_ID] : []), ...(BOOKED ? [BOOKING_CHAIN_ID] : [])];

/** Read again when the tab is shown: a faucet or a payment may have changed the balances. */
function useShownRefresh(refresh: () => Promise<void>) {
  useEffect(() => {
    const shown = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  }, [refresh]);
}

export function LiveWallet() {
  const { ready, address, usdc: held, eth, failed, refresh, switchChain, disconnect } = useWallet(QUICK ? "quickpay" : "booking");
  const { chainId } = useConnection();
  const payments = usePayments();
  useShownRefresh(refresh);

  return (
    <Screen className="home">
      <Bar here="wallet" />
      <main>
        <section className="home-lead"><h1>Your wallet<Dot /></h1><Art src={art} first sizes="(min-width: 56rem) min(46vw, 36rem), min(90vw, 27rem)" /></section>
        <section className="home-body">
          <Unfinished />
          {QUICK && BOOKED && <Link className="btn ink wide" href="/demo">Explore payment activity <Icon name="go" /></Link>}
          {!ready ? <p role="status">Checking your wallet…</p> : !address ? (
            <div className="balance"><p><b>Not connected</b><span>Your money stays in your own wallet.</span></p><ConnectButton className="btn ink small">Connect</ConnectButton></div>
          ) : (
            <>
              {!NETWORKS.includes(chainId ?? 0) && (
                <>
                  <Note icon="network" loud>Your wallet is on another network. Switch to {QUICK ? "Optimism" : "Arbitrum"} Sepolia, a test network.</Note>
                  <button className="btn ink wide" onClick={() => void switchChain()}>Switch network</button>
                </>
              )}
              {QUICK && (
                <>
                  <div className="balance">
                    <p><b>{held === undefined ? "…" : format(held, "USDC")} USDC</b><span>{eth === undefined ? "…" : format(eth, "ETH")} ETH for fees. Test money on Optimism Sepolia, with no value.</span></p>
                  </div>
                  {failed && <><Note icon="alert">Could not read your balances.</Note><button className="btn line small" onClick={() => void refresh()}>Check again</button></>}
                </>
              )}
              {BOOKED && <BookingBalance />}
              {BRIDGE && <Link className="btn line wide" href="/move">Move USDC <Icon name="go" /></Link>}
              {TUSD_BRIDGE && <Link className="btn line wide" href="/bridge">Bridge from Sepolia <Icon name="go" /></Link>}
              <p className="mono" title={address}>{shortAddress(address)}</p>
              <div className="pair">
                <Copy text={address} label="Copy address" />
                <button className="btn line small" onClick={disconnect}>Disconnect</button>
              </div>
            </>
          )}
          <Link className="btn line wide" href="/top-up">Get test funds <Icon name="plus" /></Link>
          {QUICK && <CheckEntry />}
          <nav className="tiles" aria-label="Pay or book">
            <Link href="/scan"><Icon name="scan" />Scan QR</Link>
            <Link href="/bookings" data-warm><Icon name="calendar" />Protected Booking</Link>
          </nav>
          {QUICK && (
            <>
              <h2>Activity</h2>
              {payments.length === 0 ? <p className="empty">Nothing yet. No shop nearby? <Link href="/test-qr">Make a test QR</Link> and pay it.</p> : (
                <ul className="activity">{payments.map((p) => <Row key={p.orderId} payment={p} />)}</ul>
              )}
            </>
          )}
          <AccountEntry onLeave={disconnect} />
        </section>
      </main>
    </Screen>
  );
}

function BookingBalance() {
  const { usdc: held, eth, failed, refresh } = useWallet("booking");
  useShownRefresh(refresh);
  return (
    <>
      <div className="balance">
        <p><b>{held === undefined ? "…" : format(held, "USDC")} USDC</b><span>{eth === undefined ? "…" : format(eth, "ETH")} ETH for fees. For bookings, on Arbitrum Sepolia, {QUICK ? "another" : "a"} test network. No value.</span></p>
      </div>
      {failed && <><Note icon="alert">Could not read your booking balances.</Note><button className="btn line small" onClick={() => void refresh()}>Check again</button></>}
    </>
  );
}

function Row({ payment: { orderId, status, satang, usdc: micro } }: { payment: Payment }) {
  const href = status === "settled" ? `/receipt?order=${orderId}` : status === "refunded" || status === "expired" ? null : `/pay?order=${orderId}`;
  const inside = (
    <>
      <i aria-hidden><Icon name="qr" /></i>
      <p><b>Quick Pay</b><span>{STATUS[status]}</span></p>
      <p><b>฿{baht(satang)}</b><span>{usdc(micro)} USDC</span></p>
    </>
  );
  // The link takes over the row's layout, which `.activity li` sets for its own children.
  return <li>{href ? <Link href={href} style={{ display: "flex", flex: 1, alignItems: "center", gap: "0.875rem", textDecoration: "none" }}>{inside}</Link> : inside}</li>;
}
