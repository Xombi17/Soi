"use client";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import passes from "@/art/passes.webp";
import { ConnectButton, useWallet } from "@/components/live/connect";
import { Copy } from "@/components/live/copy";
import { Art, Bar, Dot, Icon, Note, Screen } from "@/components/soi";
import { BOOKING, QUICKPAY } from "@/lib/flags";
import { readScanned } from "@/lib/live/scanned";
import { format } from "@/lib/tokens";

const QUICK = QUICKPAY === "live";
const BOOKED = BOOKING === "live";

/** `bridge` is Move USDC, handed in by the page so that a build without it carries none of its code. */
export function LiveTopUp({ bridge }: { bridge?: ReactNode }) {
  const { ready, address, usdc, eth, failed, refresh } = useWallet(QUICK ? "quickpay" : "booking");
  const [waiting, setWaiting] = useState(false);
  useEffect(() => setWaiting(!!readScanned()), []);
  // Coming back from a faucet tab should show what arrived.
  useEffect(() => {
    const shown = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  }, [refresh]);

  return (
    <Screen className="split topup">
      <Bar title="Test funds" back="/wallet" here="wallet" />
      <main>
        <section className="split-lead">
          <h1>Get test funds<Dot /></h1>
          <p>Free test money for {QUICK ? "Optimism" : "Arbitrum"} Sepolia, a test network. It has no value.</p>
          <Art src={passes} first sizes="(min-width: 56rem) min(37vw, 24rem), min(76vw, 24rem)" />
        </section>
        <section className="split-body">
          <div className="after">
            <h3>1. Copy your address</h3>
            {address ? <><p className="mono" style={{ overflowWrap: "anywhere" }}>{address}</p><Copy text={address} label="Copy address" className="btn line wide" /></>
              : ready ? <ConnectButton className="btn go wide">Connect wallet</ConnectButton> : <p role="status">Checking your wallet…</p>}
          </div>
          {QUICK && (
            <>
              <div className="after">
                <h3>2. Get test ETH for fees</h3>
                <p>About 0.0005 ETH is enough for many payments.</p>
                <a className="btn line wide" href="https://console.optimism.io/faucet" target="_blank" rel="noreferrer">Open the ETH faucet <Icon name="out" /></a>
              </div>
              <div className="after">
                <h3>3. Get test USDC</h3>
                <p>Choose “OP Sepolia” as the network.</p>
                <a className="btn line wide" href="https://faucet.circle.com" target="_blank" rel="noreferrer">Open the USDC faucet <Icon name="out" /></a>
              </div>
              {address && (
                <>
                  <Note icon="wallet"><span aria-live="polite">You have <b>{usdc === undefined ? "…" : format(usdc, "USDC")} test USDC</b> and <b>{eth === undefined ? "…" : format(eth, "ETH")} test ETH</b>{BOOKED && " on Optimism Sepolia"}.</span></Note>
                  {failed && <p role="alert">Could not read your balances. Try again.</p>}
                  <button className="btn ink wide" onClick={() => void refresh()}>Check again</button>
                </>
              )}
            </>
          )}
          {bridge}
          {BOOKED && <ForBookings />}
          {QUICK && waiting && <Link className="btn go wide" href="/pay" transitionTypes={["back"]}>Back to your payment <Icon name="go" /></Link>}
        </section>
      </main>
    </Screen>
  );
}

function ForBookings() {
  const { address, usdc, eth, failed, refresh } = useWallet("booking");
  useEffect(() => {
    const shown = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  }, [refresh]);

  return (
    <div className="after" id="bookings">
      <h2>For bookings</h2>
      <p>Bookings use Arbitrum Sepolia{QUICK && ", another test network"}. At least 0.002 ETH covers a booking and one report.</p>
      <a className="btn line wide" href="https://www.alchemy.com/faucets/arbitrum-sepolia" target="_blank" rel="noreferrer">Open the ETH faucet <Icon name="out" /></a>
      <p>For USDC, choose “Arbitrum Sepolia” as the network.</p>
      <a className="btn line wide" href="https://faucet.circle.com" target="_blank" rel="noreferrer">Open the USDC faucet <Icon name="out" /></a>
      {address && (
        <>
          <Note icon="wallet"><span aria-live="polite">You have <b>{usdc === undefined ? "…" : format(usdc, "USDC")} test USDC</b> and <b>{eth === undefined ? "…" : format(eth, "ETH")} test ETH</b> on Arbitrum Sepolia.</span></Note>
          {failed && <p role="alert">Could not read your balances. Try again.</p>}
          <button className="btn ink wide" onClick={() => void refresh()}>Check again</button>
        </>
      )}
    </div>
  );
}
