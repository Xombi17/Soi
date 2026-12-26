"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { parseEther } from "viem";
import { ConnectButton, shortAddress, useWallet } from "@/components/live/connect";
import { Copy } from "@/components/live/copy";
import { NetCoin } from "@/components/live/net-coin";
import { Bar, Dot, Icon, Screen } from "@/components/soi";
import { QUICKPAY, TUSD_BRIDGE } from "@/lib/flags";
import { readScanned } from "@/lib/live/scanned";
import { format } from "@/lib/tokens";
import "@/app/top-up/top-up.css";

const QUICK = QUICKPAY === "live";

const USDC_FAUCET = "https://faucet.circle.com";
const ENOUGH_USDC = 1_000_000n;

type Wallet = ReturnType<typeof useWallet>;

const NETWORK = { id: "gas", name: "Optimism", use: "For paying shops", sepolia: "Optimism Sepolia", choose: "OP Sepolia", ethFaucet: "https://console.optimism.io/faucet", enoughEth: parseEther("0.0005") };

export function LiveTopUp() {
  const quick = useWallet();
  const { ready, address } = quick;
  const [waiting, setWaiting] = useState(false);
  useEffect(() => setWaiting(!!readScanned()), []);
  const { refresh: refreshQuick } = quick;
  const refresh = useCallback(() => { if (QUICK) void refreshQuick(); }, [refreshQuick]);
  // Coming back from a faucet tab should show what arrived.
  useEffect(() => {
    const shown = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  }, [refresh]);

  return (
    <Screen className="funds">
      <Bar title="Test funds" back="/wallet" here="wallet" />
      <main>
        <h1>Get test funds<Dot /></h1>
        <p>Free test money for trying the app. It has no value.</p>
        <div className="funds-address">
          {address ? (
            <>
              <p className="mono" title={address}>{shortAddress(address)}</p>
              <Copy text={address} label="Copy address" className="funds-icon" iconOnly />
              <button type="button" className="funds-icon" aria-label="Check balances again" title="Check balances again" onClick={refresh}><Icon name="again" /></button>
            </>
          ) : ready ? <ConnectButton className="btn go">Connect wallet</ConnectButton> : <p role="status">Checking your wallet…</p>}
        </div>
        <div className="funds-cards">
          {QUICK && <Funds wallet={quick} />}
        </div>
        {TUSD_BRIDGE && <p className="funds-move">Bridging from Ethereum Sepolia? <Link href="/bridge">Bridge &amp; Convert ETH → tUSD</Link></p>}
        {QUICK && waiting && <Link className="funds-back" href="/pay" transitionTypes={["back"]}>Back to your payment <Icon name="go" /></Link>}
      </main>
    </Screen>
  );
}

function Funds({ wallet: { address, usdc, eth, failed } }: { wallet: Wallet }) {
  const n = NETWORK;
  const row = (label: string, amount: bigint | undefined, token: "USDC" | "ETH", enough: bigint, href: string, hint?: string) => (
    <li>
      <p><span>{label}</span><b>{!address ? "–" : amount === undefined ? "…" : format(amount, token)}</b></p>
      <span className="funds-tick">{amount !== undefined && amount >= enough && <><Icon name="check" /><span className="sr">Enough</span></>}</span>
      <a href={href} target="_blank" rel="noreferrer" aria-label={`Get ${token} for ${n.sepolia}`}>Get <Icon name="out" /></a>
      {hint && <small>{hint}</small>}
    </li>
  );
  return (
    <section className="funds-card" id={n.id} aria-labelledby={`${n.id}-name`}>
      <header>
        <NetCoin />
        <div><h2 id={`${n.id}-name`}>{n.name}</h2><p>{n.use}</p></div>
      </header>
      <ul aria-live="polite">
        {row("USDC", usdc, "USDC", ENOUGH_USDC, USDC_FAUCET, `Choose ${n.choose}`)}
        {row("ETH for fees", eth, "ETH", n.enoughEth, n.ethFaucet)}
      </ul>
      {failed && <p className="funds-failed" role="alert">Could not read your balances. Try again.</p>}
    </section>
  );
}
