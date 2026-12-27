"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { parseEther } from "viem";
import { ConnectButton, shortAddress, useWallet } from "@/components/live/connect";
import { Copy } from "@/components/live/copy";
import { NetCoin } from "@/components/live/net-coin";
import { Bar, Dot, Icon, Screen } from "@/components/soi";
import { BOOKING, QUICKPAY, TUSD_BRIDGE } from "@/lib/flags";
import { readScanned } from "@/lib/live/scanned";
import { format } from "@/lib/tokens";
import "@/app/top-up/top-up.css";

const QUICK = QUICKPAY === "live";
const BOOKED = BOOKING === "live";

const USDC_FAUCET = "https://faucet.circle.com";
const ENOUGH_USDC = 1_000_000n;

type Wallet = ReturnType<typeof useWallet>;

const NETWORKS = {
  optimism: { id: "gas", name: "Optimism", use: "For paying shops", sepolia: "Optimism Sepolia", choose: "OP Sepolia", ethFaucet: "https://console.optimism.io/faucet", enoughEth: parseEther("0.0005") },
  arbitrum: { id: "bookings", name: "Arbitrum", use: "For Kleros disputes", sepolia: "Arbitrum Sepolia", choose: "Arbitrum Sepolia", ethFaucet: "https://www.alchemy.com/faucets/arbitrum-sepolia", enoughEth: parseEther("0.002") },
} as const;

export function LiveTopUp() {
  // Both chains are configured in every live build, so reading both is safe.
  const quick = useWallet("quickpay");
  const booked = useWallet("booking");
  const { ready, address } = quick;
  const [waiting, setWaiting] = useState(false);
  useEffect(() => setWaiting(!!readScanned()), []);
  const { refresh: refreshQuick } = quick;
  const { refresh: refreshBooked } = booked;
  const refresh = useCallback(() => {
    if (QUICK) void refreshQuick();
    if (BOOKED) void refreshBooked();
  }, [refreshQuick, refreshBooked]);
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
          {QUICK && <Funds side="optimism" wallet={quick} />}
          {BOOKED && <Funds side="arbitrum" wallet={booked} />}
        </div>
        {TUSD_BRIDGE && <p className="funds-move">Bridging from Ethereum Sepolia? <Link href="/bridge">Bridge &amp; Convert ETH → tUSD</Link></p>}
        {QUICK && waiting && <Link className="funds-back" href="/pay" transitionTypes={["back"]}>Back to your payment <Icon name="go" /></Link>}
      </main>
    </Screen>
  );
}

function Funds({ side, wallet: { address, usdc, eth, failed } }: { side: keyof typeof NETWORKS; wallet: Wallet }) {
  const n = NETWORKS[side];
  const row = (label: string, amount: bigint | undefined, token: "tUSD" | "USDC" | "ETH", enough: bigint, href?: string, hint?: string) => {
    const external = href?.startsWith("http");
    return (
      <li>
        <p><span>{label}</span><b>{!address ? "–" : amount === undefined ? "…" : format(amount, token === "ETH" ? "ETH" : "tUSD")}</b></p>
        <span className="funds-tick">{amount !== undefined && amount >= enough && <><Icon name="check" /><span className="sr">Enough</span></>}</span>
        {href ? <a href={href} {...(external && { target: "_blank", rel: "noreferrer" })} aria-label={`Get ${token} for ${n.sepolia}`}>Get <Icon name="out" /></a> : <span />}
        {hint && <small>{hint}</small>}
      </li>
    );
  };
  return (
    <section className="funds-card" id={n.id} aria-labelledby={`${n.id}-name`}>
      <header>
        <NetCoin side={side} />
        <div><h2 id={`${n.id}-name`}>{n.name}</h2><p>{n.use}</p></div>
      </header>
      <ul aria-live="polite">
        {side === "optimism"
          ? row("tUSD", usdc, "tUSD", ENOUGH_USDC, TUSD_BRIDGE ? "/bridge" : undefined, TUSD_BRIDGE ? "Bridge ETH on Sepolia to get tUSD" : "Provided for the demo")
          : row("USDC", usdc, "USDC", ENOUGH_USDC, USDC_FAUCET, `Choose ${n.choose}`)}
        {row("ETH for fees", eth, "ETH", n.enoughEth, n.ethFaucet)}
      </ul>
      {failed && <p className="funds-failed" role="alert">Could not read your balances. Try again.</p>}
    </section>
  );
}
