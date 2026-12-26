"use client";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useReadContract } from "wagmi";
import { formatEther, formatUnits } from "viem";
import type { Hex } from "@ethcm/api";
import { ConnectButton, shortAddress, useWallet } from "@/components/live/connect";
import { Copy } from "@/components/live/copy";
import { Bar, Dot, Icon, Note, Screen } from "@/components/soi";
import { ethSepoliaTxUrl, txUrl } from "@/lib/live/chain";
import { useAction } from "@/lib/live/booking/use-action";
import {
  ETH_TO_TUSD_SWAP,
  ethBridgeCall,
  parseEthInput,
  quoteBridge,
  quoteEthBridge,
  swapCall,
  TUSD_ADDRESS,
  TUSD_BALANCE_ABI,
  TUSD_CHAIN_ID,
  type EthBridgeQuote,
} from "@/lib/live/tusd-bridge";
import "@/app/bridge/bridge.css";

const GAS_RESERVE = 50_000_000_000_000n; // 0.00005 ETH for the OP Sepolia swap transaction
const SOURCE_GAS_RESERVE = 100_000_000_000_000n; // 0.0001 ETH for the Ethereum Sepolia bridge transaction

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

function BridgeOutcome({ outcome, hash, last }: {
  outcome: ReturnType<typeof useAction>["outcome"];
  hash?: Hex;
  last?: { hash: Hex; ethWei: bigint };
}) {
  if (last) {
    return (
      <div className="bridge-ok" role="status">
        <p>Bridged {ethText(last.ethWei)} to Optimism Sepolia. Wormhole will deliver the ETH to your address after Ethereum finality (~15–20 min). <a href={ethSepoliaTxUrl(last.hash)} target="_blank" rel="noreferrer">View transaction <Icon name="out" /></a></p>
        <p className="bridge-small">Once it arrives, switch to Optimism Sepolia and convert it to tUSD in step 2 below.</p>
      </div>
    );
  }
  if (!outcome || outcome.kind === "done") return null;
  if (outcome.kind === "declined") return <p className="bridge-problem" role="alert">You declined in your wallet. Nothing was sent.</p>;
  const message = outcome.kind === "refused"
    ? `The bridge did not go through${outcome.reason ? `: ${outcome.reason}` : "."}`
    : "We could not confirm the bridge. Check the transaction before trying again.";
  const link = outcome.hash ?? hash;
  return <p className="bridge-problem" role="alert">{message}{link && <> <a href={ethSepoliaTxUrl(link)} target="_blank" rel="noreferrer">View transaction <Icon name="out" /></a></>}</p>;
}

export function TusdBridgeScreen() {
  const source = useWallet("bridgeSource");
  const target = useWallet("quickpay");
  const { ready, address } = source;
  const bridgeSend = useAction();
  const send = useAction();
  const [bridgeText, setBridgeText] = useState("");
  const [swapText, setSwapText] = useState("");
  const [bridgeNotice, setBridgeNotice] = useState<string>();
  const [lastBridge, setLastBridge] = useState<{ hash: Hex; ethWei: bigint }>();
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
    void source.refresh();
    void target.refresh();
    void tusd.refetch();
  };

  useEffect(() => {
    const shown = () => {
      if (document.visibilityState === "visible") {
        void source.refresh();
        void target.refresh();
        void tusd.refetch();
      }
    };
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  }, [source.refresh, target.refresh, tusd.refetch]); // eslint-disable-line react-hooks/exhaustive-deps

  // Step 1: direct Wormhole Executor bridge from Ethereum Sepolia to Optimism Sepolia.
  const bridgeWei = parseEthInput(bridgeText);
  const bridgeQuote = useQuery({
    queryKey: ["eth-bridge-quote", bridgeWei?.toString() ?? "none"],
    queryFn: ({ signal }) => quoteEthBridge(bridgeWei as bigint, signal),
    enabled: bridgeWei !== null,
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: 1,
  });
  const bridgeReady = !!bridgeQuote.data && bridgeQuote.data.ethWei === bridgeWei?.toString();
  const bridgeFee = bridgeReady && bridgeQuote.data ? BigInt(bridgeQuote.data.executionFee) + BigInt(bridgeQuote.data.messageFee) : undefined;
  const bridgeTotal = bridgeReady && bridgeQuote.data ? BigInt(bridgeQuote.data.totalValueWei) : undefined;
  const bridgeShortGas = bridgeWei !== null && bridgeTotal !== undefined && source.eth !== undefined && source.eth < bridgeTotal + SOURCE_GAS_RESERVE;
  const bridgeInvalid = bridgeText.trim() !== "" && bridgeWei === null;
  const canBridge = !!address && source.rightChain && bridgeWei !== null && bridgeReady && !bridgeShortGas && !bridgeSend.busy;
  const bridgeLabel = bridgeSend.busy === "wallet" ? "Confirm in your wallet"
    : bridgeSend.busy === "mining" ? "Bridging…"
    : bridgeSend.busy === "checking" ? "Checking…"
    : "Bridge ETH to Optimism Sepolia";

  const setBridgeMax = () => {
    if (source.eth === undefined) return;
    const max = source.eth > SOURCE_GAS_RESERVE + (bridgeFee ?? 0n) ? source.eth - SOURCE_GAS_RESERVE - (bridgeFee ?? 0n) : 0n;
    if (max > 0n) setBridgeText(trim(formatEther(max)));
  };

  const bridge = async () => {
    if (!canBridge || bridgeWei === null || !address || !bridgeQuote.data) return;
    setBridgeNotice(undefined);
    setLastBridge(undefined);
    bridgeSend.reset();
    let fresh: EthBridgeQuote;
    try {
      fresh = await quoteEthBridge(bridgeWei);
    } catch {
      setBridgeNotice("Could not refresh the bridge quote. Nothing was sent. Try again.");
      return;
    }
    if (fresh.totalValueWei !== bridgeQuote.data.totalValueWei) {
      void bridgeQuote.refetch();
      setBridgeNotice("The bridge fee changed. Check the new total, then tap again. Nothing was sent.");
      return;
    }
    const outcome = await bridgeSend.run(ethBridgeCall(fresh, address));
    if (outcome?.kind === "done") {
      setLastBridge({ hash: outcome.hash, ethWei: bridgeWei });
      setBridgeText("");
      setSwapText(trim(formatEther(bridgeWei)));
      refresh();
    }
  };

  // Step 2: convert OP Sepolia ETH to tUSD at the demo swap contract.
  const ethWei = parseEthInput(swapText);
  const quote = useQuery({
    queryKey: ["tusd-bridge-quote", ethWei?.toString() ?? "none"],
    queryFn: ({ signal }) => quoteBridge(ethWei as bigint, signal),
    enabled: ethWei !== null,
    staleTime: 15_000,
    retry: 1,
  });
  const quoteReady = !!quote.data && quote.data.ethWei === ethWei?.toString();
  const shortGas = ethWei !== null && target.eth !== undefined && target.eth < ethWei + GAS_RESERVE;
  const invalid = swapText.trim() !== "" && ethWei === null;
  const canConvert = !!address && target.rightChain && ethWei !== null && quoteReady && !shortGas && !send.busy;
  const label = send.busy === "wallet" ? "Confirm in your wallet"
    : send.busy === "mining" ? "Converting…"
    : send.busy === "checking" ? "Checking…"
    : "Convert to tUSD";

  const setMax = () => {
    if (target.eth === undefined) return;
    const max = target.eth > GAS_RESERVE ? target.eth - GAS_RESERVE : 0n;
    if (max > 0n) setSwapText(trim(formatEther(max)));
  };

  const convert = async () => {
    if (!canConvert || ethWei === null || !quote.data) return;
    setLast(undefined);
    send.reset();
    const outcome = await send.run(swapCall(ethWei));
    if (outcome?.kind === "done") {
      setLast({ hash: outcome.hash, tusdOut: quote.data.tusdOut });
      setSwapText("");
      refresh();
    }
  };

  return (
    <Screen className="bridge-tusd">
      <Bar title="Bridge from Sepolia" back="/top-up" here="wallet" />
      <main>
        <h1>Bridge from Sepolia<Dot /></h1>
        <p>Bridge test ETH from Ethereum Sepolia to Optimism Sepolia, then convert it to tUSD.</p>

        <div className="bridge-wallet">
          {!ready ? <p role="status">Checking your wallet…</p> : !address ? (
            <><p>Connect the wallet you will use on both testnets.</p><ConnectButton className="btn ink">Connect wallet</ConnectButton></>
          ) : (
            <>
              <span className="mono" title={address}>{shortAddress(address)}</span>
              <Copy text={address} label="Copy address" iconOnly className="funds-icon" />
              <button type="button" className="funds-icon" aria-label="Refresh balances" title="Refresh balances" onClick={refresh}><Icon name="again" /></button>
            </>
          )}
        </div>

        <section className="bridge-step" aria-labelledby="bridge-step-one">
          <h2 id="bridge-step-one"><span>1</span> Bridge ETH from Ethereum Sepolia</h2>
          <p>Send test ETH to the same address on <b>Optimism Sepolia</b> through Wormhole&apos;s Executor contract. Wormhole relays it automatically after Ethereum finality (~15–20 min); no second redemption transaction.</p>

          {address && !source.rightChain && (
            <><Note icon="network" loud>Your wallet is on another network. Switch it to Ethereum Sepolia to bridge.</Note>
              <button type="button" className="btn ink wide" onClick={() => void source.switchChain()}>Switch to Ethereum Sepolia</button></>
          )}
          <p className="bridge-balances">Your Ethereum Sepolia balance: <b>{address ? ethText(source.eth) : "–"}</b></p>

          <label htmlFor="bridge-amount">ETH to bridge</label>
          <div className="bridge-amount">
            <input id="bridge-amount" value={bridgeText} onChange={(event) => { setBridgeText(event.target.value); setBridgeNotice(undefined); setLastBridge(undefined); bridgeSend.reset(); }}
              placeholder="0.0002" inputMode="decimal" autoComplete="off" spellCheck={false} disabled={!!bridgeSend.busy} />
            <button type="button" onClick={setBridgeMax} disabled={!source.eth || !!bridgeSend.busy}>Max</button>
          </div>
          {bridgeInvalid && <p className="bridge-problem" role="alert">Enter an ETH amount above 0, up to 1,000 ETH.</p>}
          {bridgeWei !== null && (
            <p className="bridge-quote" aria-live="polite">
              {bridgeQuote.isFetching && !bridgeReady ? "Checking the bridge route…"
                : bridgeQuote.isError && !bridgeReady ? "Could not get a bridge quote. Try again."
                : bridgeReady && bridgeQuote.data && bridgeFee !== undefined && bridgeTotal !== undefined ? (
                  <>You bridge <b>{ethText(bridgeWei)}</b> <span>Wormhole fee {ethText(bridgeFee)} ETH · Total {ethText(bridgeTotal)} ETH</span></>
                ) : "Checking the bridge route…"}
            </p>
          )}
          {bridgeShortGas && <Note icon="alert" loud>Keep a little Sepolia ETH for the source transaction fee. Enter a smaller amount or add Ethereum Sepolia ETH.</Note>}
          <button type="button" className="btn ink wide" disabled={!canBridge} aria-busy={!!bridgeSend.busy} onClick={() => void bridge()}>{bridgeLabel}</button>
          {bridgeNotice && <p className="bridge-problem" role="alert">{bridgeNotice}</p>}
          <BridgeOutcome outcome={bridgeSend.outcome} hash={bridgeSend.hash} last={lastBridge} />
          <p className="bridge-small">This calls Wormhole&apos;s Executor Token Bridge contract directly on Ethereum Sepolia. Testnet only; no real money.</p>
        </section>

        <section className="bridge-step" aria-labelledby="bridge-step-two">
          <h2 id="bridge-step-two"><span>2</span> Convert ETH to tUSD on Optimism Sepolia</h2>
          <p>Once your ETH arrives on Optimism Sepolia, convert it to <b>Test USD (tUSD)</b> at the demo rate. No swap fee.</p>

          {address && !target.rightChain && (
            <><Note icon="network" loud>Switch your wallet to Optimism Sepolia to convert. Your bridged ETH arrives at the same address.</Note>
              <button type="button" className="btn ink wide" onClick={() => void target.switchChain()}>Switch to Optimism Sepolia</button></>
          )}
          <p className="bridge-balances">Your OP Sepolia balances: <b>{address ? ethText(target.eth) : "–"}</b> · <b>{address ? (tusd.data === undefined ? "…" : tusdText(tusd.data)) : "–"}</b></p>
          <label htmlFor="bridge-amount-op">ETH to convert</label>
          <div className="bridge-amount">
            <input id="bridge-amount-op" value={swapText} onChange={(event) => { setSwapText(event.target.value); setLast(undefined); send.reset(); }}
              placeholder="0.0002" inputMode="decimal" autoComplete="off" spellCheck={false} disabled={!!send.busy} />
            <button type="button" onClick={setMax} disabled={!target.eth || !!send.busy}>Max</button>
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
