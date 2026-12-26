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
  convertBridge,
  ethBridgeCall,
  parseEthInput,
  quoteBridge,
  quoteEthBridge,
  TUSD_ADDRESS,
  TUSD_BALANCE_ABI,
  TUSD_CHAIN_ID,
  type EthBridgeQuote,
} from "@/lib/live/tusd-bridge";
import "@/app/bridge/bridge.css";

const SOURCE_GAS_RESERVE = 100_000_000_000_000n; // 0.0001 ETH for the Ethereum Sepolia bridge transaction
const POLL_MS = 15_000;

const trim = (value: string) => value.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") || "0";
const ethText = (wei: bigint | undefined) => (wei === undefined ? "…" : `${trim(formatEther(wei))} ETH`);
const tusdText = (raw: bigint | string | undefined) =>
  raw === undefined ? "…" : `${trim(formatUnits(BigInt(raw), 6))} tUSD`;

function BridgeFailure({ outcome, hash }: { outcome: ReturnType<typeof useAction>["outcome"]; hash?: Hex }) {
  if (!outcome || outcome.kind === "done") return null;
  if (outcome.kind === "declined") {
    return <p className="bridge-problem" role="alert">You declined in your wallet. Nothing was sent.</p>;
  }
  const message = outcome.kind === "refused"
    ? `The bridge did not go through${outcome.reason ? `: ${outcome.reason}` : "."}`
    : "We could not confirm the bridge transaction. Check it on the explorer before trying again.";
  const link = outcome.hash ?? hash;
  return (
    <p className="bridge-problem" role="alert">
      {message}{link && <> <a href={ethSepoliaTxUrl(link)} target="_blank" rel="noreferrer">View transaction <Icon name="out" /></a></>}
    </p>
  );
}

export function TusdBridgeScreen() {
  const source = useWallet("bridgeSource");
  const { ready, address } = source;
  const bridgeSend = useAction();
  const [amountText, setAmountText] = useState("");
  const [notice, setNotice] = useState<string>();
  const [checkingQuote, setCheckingQuote] = useState(false);
  const [pending, setPending] = useState<{ sourceTx: Hex; sender: Hex; ethWei: bigint }>();
  const [payoutError, setPayoutError] = useState<string>();
  const [last, setLast] = useState<{ sourceTx: Hex; payoutTxHash: Hex; ethWei: bigint; tusdOut: string }>();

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
    void tusd.refetch();
  };

  useEffect(() => {
    const shown = () => {
      if (document.visibilityState === "visible") {
        void source.refresh();
        void tusd.refetch();
      }
    };
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  }, [source.refresh, tusd.refetch]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ask the backend to credit tUSD once the source transaction is mined. It is idempotent, so
  // polling the same transaction is safe; if the operator has no float yet it waits for the ETH.
  useEffect(() => {
    if (!pending) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const credited = await convertBridge(pending.sourceTx);
        if (stopped) return;
        if (credited.status === "paid" && credited.payoutTxHash && credited.tusdOut) {
          setPayoutError(undefined);
          setPending(undefined);
          setLast({
            sourceTx: pending.sourceTx,
            payoutTxHash: credited.payoutTxHash,
            ethWei: BigInt(credited.ethWei),
            tusdOut: credited.tusdOut,
          });
          refresh();
          return;
        }
        setPayoutError(undefined);
      } catch (error) {
        if (stopped) return;
        setPayoutError(error instanceof Error ? error.message : "Could not credit tUSD yet.");
      }
      timer = setTimeout(() => { void poll(); }, POLL_MS);
    };
    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [pending?.sourceTx]); // eslint-disable-line react-hooks/exhaustive-deps

  const ethWei = parseEthInput(amountText);
  const bridgeQuote = useQuery({
    queryKey: ["eth-bridge-quote", ethWei?.toString() ?? "none"],
    queryFn: ({ signal }) => quoteEthBridge(ethWei as bigint, signal),
    enabled: ethWei !== null,
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: 1,
  });
  const tusdQuote = useQuery({
    queryKey: ["tusd-bridge-quote", ethWei?.toString() ?? "none"],
    queryFn: ({ signal }) => quoteBridge(ethWei as bigint, signal),
    enabled: ethWei !== null,
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: 1,
  });

  const bridgeReady = !!bridgeQuote.data && bridgeQuote.data.ethWei === ethWei?.toString();
  const tusdReady = !!tusdQuote.data && tusdQuote.data.ethWei === ethWei?.toString();
  const bridgeFee = bridgeReady && bridgeQuote.data
    ? BigInt(bridgeQuote.data.executionFee) + BigInt(bridgeQuote.data.messageFee)
    : undefined;
  const bridgeTotal = bridgeReady && bridgeQuote.data ? BigInt(bridgeQuote.data.totalValueWei) : undefined;
  const shortGas = ethWei !== null && bridgeTotal !== undefined && source.eth !== undefined
    && source.eth < bridgeTotal + SOURCE_GAS_RESERVE;
  const invalid = amountText.trim() !== "" && ethWei === null;
  const busy = checkingQuote || !!bridgeSend.busy || !!pending;
  const canBridge = !!address && source.rightChain && ethWei !== null && bridgeReady && tusdReady
    && !shortGas && !busy;
  const label = bridgeSend.busy === "wallet" ? "Confirm in your wallet"
    : bridgeSend.busy === "mining" ? "Bridging…"
    : bridgeSend.busy === "checking" ? "Checking…"
    : checkingQuote ? "Checking…"
    : pending ? (payoutError ? "Waiting for tUSD… retrying" : "Sending tUSD to your wallet…")
    : "Bridge & Convert to tUSD";

  const setMax = () => {
    if (source.eth === undefined) return;
    const fee = bridgeFee ?? 0n;
    const max = source.eth > SOURCE_GAS_RESERVE + fee ? source.eth - SOURCE_GAS_RESERVE - fee : 0n;
    if (max > 0n) setAmountText(trim(formatEther(max)));
  };

  const bridge = async () => {
    if (!canBridge || ethWei === null || !address || !bridgeQuote.data || !tusdQuote.data) return;
    setNotice(undefined);
    setLast(undefined);
    setPayoutError(undefined);
    bridgeSend.reset();
    setCheckingQuote(true);
    try {
      let fresh: EthBridgeQuote;
      try {
        fresh = await quoteEthBridge(ethWei);
      } catch {
        setNotice("Could not refresh the bridge quote. Nothing was sent. Try again.");
        return;
      }
      if (fresh.totalValueWei !== bridgeQuote.data.totalValueWei) {
        void bridgeQuote.refetch();
        setNotice("The bridge fee changed. Check the new total, then tap again. Nothing was sent.");
        return;
      }
      const outcome = await bridgeSend.run(ethBridgeCall(fresh, address));
      if (outcome?.kind === "done") {
        setAmountText("");
        setPending({ sourceTx: outcome.hash, sender: address, ethWei });
        void source.refresh();
      }
    } finally {
      setCheckingQuote(false);
    }
  };

  return (
    <Screen className="bridge-tusd">
      <Bar title="Bridge & Convert" back="/top-up" here="wallet" />
      <main>
        <h1>Bridge &amp; Convert<Dot /></h1>
        <p>Send test ETH on Ethereum Sepolia. We bridge it to our wallet on Optimism Sepolia and send you the tUSD equivalent automatically — no second transaction.</p>

        <div className="bridge-wallet">
          {!ready ? <p role="status">Checking your wallet…</p> : !address ? (
            <><p>Connect the wallet you will use on Ethereum Sepolia.</p><ConnectButton className="btn ink">Connect wallet</ConnectButton></>
          ) : (
            <>
              <span className="mono" title={address}>{shortAddress(address)}</span>
              <Copy text={address} label="Copy address" iconOnly className="funds-icon" />
              <button type="button" className="funds-icon" aria-label="Refresh balances" title="Refresh balances" onClick={refresh}><Icon name="again" /></button>
            </>
          )}
        </div>

        <section className="bridge-step" aria-labelledby="bridge-step-one">
          <h2 id="bridge-step-one"><span>1</span> Bridge &amp; Convert</h2>
          <p>Confirm one transaction on Ethereum Sepolia. Wormhole delivers the ETH to our Payout wallet on Optimism Sepolia after Ethereum finality (~15–20 min). We then send the tUSD equivalent to your address automatically.</p>

          {address && !source.rightChain && (
            <><Note icon="network" loud>Your wallet is on another network. Switch it to Ethereum Sepolia to bridge.</Note>
              <button type="button" className="btn ink wide" onClick={() => void source.switchChain()}>Switch to Ethereum Sepolia</button></>
          )}

          <p className="bridge-balances">
            Ethereum Sepolia ETH: <b>{address ? ethText(source.eth) : "–"}</b>
            {address && <> · Optimism Sepolia tUSD: <b>{tusd.data === undefined ? "…" : tusdText(tusd.data)}</b></>}
          </p>

          <label htmlFor="bridge-amount">ETH to bridge &amp; convert</label>
          <div className="bridge-amount">
            <input id="bridge-amount" value={amountText}
              onChange={(event) => { setAmountText(event.target.value); setNotice(undefined); setLast(undefined); setPayoutError(undefined); bridgeSend.reset(); }}
              placeholder="0.0002" inputMode="decimal" autoComplete="off" spellCheck={false} disabled={busy} />
            <button type="button" onClick={setMax} disabled={!source.eth || busy}>Max</button>
          </div>
          {invalid && <p className="bridge-problem" role="alert">Enter an ETH amount above 0, up to 1,000 ETH.</p>}
          {ethWei !== null && (
            <p className="bridge-quote" aria-live="polite">
              {bridgeQuote.isError && !bridgeReady ? "Could not get a bridge quote. Try again."
                : tusdQuote.isError && !tusdReady ? "Could not get a tUSD quote. Try again."
                : !bridgeReady || !tusdReady ? "Checking the route and rate…"
                : bridgeQuote.data && tusdQuote.data && bridgeFee !== undefined && bridgeTotal !== undefined ? (
                  <>You receive <b>{tusdText(tusdQuote.data.tusdOut)}</b> <span>Bridge fee {ethText(bridgeFee)} · total {ethText(bridgeTotal)}</span></>
                ) : "Checking the route and rate…"}
            </p>
          )}
          {shortGas && <Note icon="alert" loud>Keep a little Sepolia ETH for the source transaction fee. Enter a smaller amount or add Ethereum Sepolia ETH.</Note>}
          <button type="button" className="btn go wide" disabled={!canBridge} aria-busy={busy} onClick={() => void bridge()}>{label}</button>
          {notice && <p className="bridge-problem" role="alert">{notice}</p>}
          <BridgeFailure outcome={bridgeSend.outcome} hash={bridgeSend.hash} />

          {pending && (
            <div className="bridge-ok" role="status">
              <p>Bridge transaction sent for {ethText(pending.ethWei)}. Your tUSD is on its way to your wallet automatically. <a href={ethSepoliaTxUrl(pending.sourceTx)} target="_blank" rel="noreferrer">View bridge transaction <Icon name="out" /></a></p>
              <p className="bridge-small">If our payout balance is temporarily below your amount, we wait for your ETH to land in our Optimism Sepolia wallet and send the tUSD as soon as it arrives (~15–20 min after Ethereum finality). Keep this page open; no further action is needed.</p>
              {payoutError && <p className="bridge-problem" role="alert">tUSD not sent yet: {payoutError} Retrying…</p>}
            </div>
          )}

          {last && !pending && (
            <div className="bridge-ok" role="status">
              <p>Converted {ethText(last.ethWei)} to {tusdText(last.tusdOut)}. <a href={txUrl(last.payoutTxHash)} target="_blank" rel="noreferrer">View tUSD transaction <Icon name="out" /></a></p>
              <p className="bridge-small">Your ETH is on its way to our Optimism Sepolia payout wallet after Ethereum finality. <a href={ethSepoliaTxUrl(last.sourceTx)} target="_blank" rel="noreferrer">View bridge transaction <Icon name="out" /></a></p>
            </div>
          )}

          <p className="bridge-small">ETH is bridged to our payout wallet {bridgeQuote.data ? shortAddress(bridgeQuote.data.recipient) : "…"} on Optimism Sepolia. tUSD is sent to the same address you used on Ethereum Sepolia. Testnet only; no real money.</p>
        </section>

        <p className="bridge-foot">tUSD is a testnet token with no value, issued by this demo (not USDC or USDT). <a href={`https://sepolia-optimism.etherscan.io/address/${TUSD_ADDRESS}`} target="_blank" rel="noreferrer">View tUSD contract <Icon name="out" /></a></p>
      </main>
    </Screen>
  );
}
