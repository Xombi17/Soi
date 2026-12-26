"use client";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useReadContract } from "wagmi";
import { formatEther, formatUnits } from "viem";
import type { Hex } from "@ethcm/api";
import { ConnectButton, shortAddress, useWallet } from "@/components/live/connect";
import { Copy } from "@/components/live/copy";
import { Bar, Dot, Icon, Note, Screen } from "@/components/soi";
import { txUrl } from "@/lib/live/chain";
import { useAction } from "@/lib/live/booking/use-action";
import {
  ETH_TO_TUSD_SWAP,
  parseEthInput,
  PORTAL_BRIDGE_URL,
  quoteBridge,
  swapCall,
  TUSD_ADDRESS,
  TUSD_BALANCE_ABI,
  TUSD_CHAIN_ID,
} from "@/lib/live/tusd-bridge";
import "@/app/bridge/bridge.css";

const GAS_RESERVE = 50_000_000_000_000n; // 0.00005 ETH for the swap transaction

const trim = (value: string) => value.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") || "0";
const ethText = (wei: bigint | undefined) => (wei === undefined ? "…" : `${trim(formatEther(wei))} ETH`);
const tusdText = (raw: bigint | string | undefined) =>
  raw === undefined ? "…" : `${trim(formatUnits(BigInt(raw), 6))} tUSD`;

function Outcome({ outcome, hash, tusdOut }: { outcome: ReturnType<typeof useAction>["outcome"]; hash?: Hex; tusdOut?: string }) {
  if (!outcome) return null;
  if (outcome.kind === "done") {
    return (
      <p className="bridge-ok" role="status">
        Converted to {tusdText(tusdOut)}. <a href={txUrl(outcome.hash)} target="_blank" rel="noreferrer">View transaction <Icon name="out" /></a>
      </p>
    );
  }
  if (outcome.kind === "declined") return <p className="bridge-problem" role="alert">You declined in your wallet. Nothing was sent.</p>;
  const message = outcome.kind === "refused"
    ? `The conversion did not go through${outcome.reason ? `: ${outcome.reason}` : "."}`
    : "We could not confirm the conversion. Check the transaction before trying again.";
  const link = outcome.hash ?? hash;
  return <p className="bridge-problem" role="alert">{message}{link && <> <a href={txUrl(link)} target="_blank" rel="noreferrer">View transaction <Icon name="out" /></a></>}</p>;
}

export function TusdBridgeScreen() {
  const wallet = useWallet("quickpay");
  const { ready, address, rightChain, eth } = wallet;
  const send = useAction();
  const [text, setText] = useState("");
  const [last, setLast] = useState<{ hash: Hex; tusdOut: string }>();

  const tusd = useReadContract({
    address: TUSD_ADDRESS,
    abi: TUSD_BALANCE_ABI,
    functionName: "balanceOf",
    args: address && [address],
    chainId: TUSD_CHAIN_ID,
    query: { enabled: !!address },
  });

  const refresh = () => {
    void wallet.refresh();
    void tusd.refetch();
  };

  useEffect(() => {
    const shown = () => {
      if (document.visibilityState === "visible") {
        void wallet.refresh();
        void tusd.refetch();
      }
    };
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  }, [wallet.refresh, tusd.refetch]); // eslint-disable-line react-hooks/exhaustive-deps

  const ethWei = parseEthInput(text);
  const quote = useQuery({
    queryKey: ["tusd-bridge-quote", ethWei?.toString() ?? "none"],
    queryFn: ({ signal }) => quoteBridge(ethWei as bigint, signal),
    enabled: ethWei !== null,
    staleTime: 15_000,
    retry: 1,
  });

  const quoteReady = !!quote.data && quote.data.ethWei === ethWei?.toString();
  const shortGas = ethWei !== null && eth !== undefined && eth < ethWei + GAS_RESERVE;
  const invalid = text.trim() !== "" && ethWei === null;
  const canConvert = !!address && rightChain && ethWei !== null && quoteReady && !shortGas && !send.busy;
  const label = send.busy === "wallet" ? "Confirm in your wallet"
    : send.busy === "mining" ? "Converting…"
    : send.busy === "checking" ? "Checking…"
    : "Convert to tUSD";

  const setMax = () => {
    if (eth === undefined) return;
    const max = eth > GAS_RESERVE ? eth - GAS_RESERVE : 0n;
    if (max > 0n) setText(trim(formatEther(max)));
  };

  const convert = async () => {
    if (!canConvert || ethWei === null || !quote.data) return;
    setLast(undefined);
    send.reset();
    const outcome = await send.run(swapCall(ethWei));
    if (outcome?.kind === "done") {
      setLast({ hash: outcome.hash, tusdOut: quote.data.tusdOut });
      setText("");
      refresh();
    }
  };

  return (
    <Screen className="bridge-tusd">
      <Bar title="Bridge from Sepolia" back="/top-up" here="wallet" />
      <main>
        <h1>Bridge from Sepolia<Dot /></h1>
        <p>Bring test ETH from Ethereum Sepolia, then convert it to tUSD on Optimism Sepolia.</p>

        <div className="bridge-wallet">
          {!ready ? <p role="status">Checking your wallet…</p> : !address ? (
            <><p>Connect the wallet you will use on Optimism Sepolia.</p><ConnectButton className="btn ink">Connect wallet</ConnectButton></>
          ) : (
            <>
              <span className="mono" title={address}>{shortAddress(address)}</span>
              <Copy text={address} label="Copy address" iconOnly className="funds-icon" />
              <button type="button" className="funds-icon" aria-label="Refresh balances" title="Refresh balances" onClick={refresh}><Icon name="again" /></button>
            </>
          )}
        </div>

        {ready && address && !rightChain && (
          <><Note icon="network" loud>Your wallet is on another network. Switch it to Optimism Sepolia before converting.</Note>
            <button type="button" className="btn ink wide" onClick={() => void wallet.switchChain()}>Switch to Optimism Sepolia</button></>
        )}

        <section className="bridge-step" aria-labelledby="bridge-step-one">
          <h2 id="bridge-step-one"><span>1</span> Bridge ETH with Portal</h2>
          <p>On Portal Bridge choose <b>Ethereum Sepolia</b> as the source, <b>ETH</b> as the token, and <b>Optimism Sepolia</b> as the destination. Send it to your connected address.</p>
          {address && <p className="bridge-route mono">{shortAddress(address)} on Ethereum Sepolia → same address on Optimism Sepolia</p>}
          <a className="btn ink wide" href={PORTAL_BRIDGE_URL} target="_blank" rel="noreferrer">Open Portal Bridge <Icon name="out" /></a>
          <p className="bridge-small">The Portal page is operated by Wormhole. Testnet only; no real money.</p>
        </section>

        <section className="bridge-step" aria-labelledby="bridge-step-two">
          <h2 id="bridge-step-two"><span>2</span> Convert ETH to tUSD</h2>
          <p>Once your ETH arrives on Optimism Sepolia, convert it to <b>Test USD (tUSD)</b> at the demo rate. No swap fee.</p>
          <p className="bridge-balances">Your OP Sepolia balances: <b>{ethText(eth)}</b> · <b>{tusd.data === undefined ? "…" : tusdText(tusd.data)}</b></p>
          <label htmlFor="bridge-amount">ETH to convert</label>
          <div className="bridge-amount">
            <input id="bridge-amount" value={text} onChange={(event) => { setText(event.target.value); setLast(undefined); send.reset(); }}
              placeholder="0.0002" inputMode="decimal" autoComplete="off" spellCheck={false} disabled={!!send.busy} />
            <button type="button" onClick={setMax} disabled={!eth || !!send.busy}>Max</button>
          </div>
          {invalid && <p className="bridge-problem" role="alert">Enter an ETH amount above 0, up to 1,000 ETH.</p>}
          {ethWei !== null && (
            <p className="bridge-quote" aria-live="polite">
              {quote.isFetching && !quoteReady ? "Checking the rate…"
                : quote.isError && !quoteReady ? "Could not get a quote. Try again."
                : quoteReady && quote.data ? <>You get <b>{tusdText(quote.data.tusdOut)}</b> <span>(1 ETH = {trim(formatUnits(BigInt(quote.data.tusdPerEth), 6))} tUSD)</span></>
                : "Checking the rate…"}
            </p>
          )}
          {shortGas && <Note icon="alert" loud>Keep a little ETH for the network fee. Enter a smaller amount or add test ETH.</Note>}
          <button type="button" className="btn go wide" disabled={!canConvert} aria-busy={!!send.busy} onClick={() => void convert()}>{label}</button>
          <Outcome outcome={send.outcome} hash={send.hash} tusdOut={last?.tusdOut} />
          {send.outcome?.kind === "unknown" && !last && <p className="bridge-small">Check the transaction on the explorer before trying again.</p>}
        </section>

        <p className="bridge-foot">tUSD is a testnet token with no value, issued by this demo (not USDC or USDT). The rate is set by the swap contract owner. <a href={`https://sepolia-optimism.etherscan.io/address/${ETH_TO_TUSD_SWAP}`} target="_blank" rel="noreferrer">View swap contract <Icon name="out" /></a></p>
      </main>
    </Screen>
  );
}
