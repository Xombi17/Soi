"use client";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useConnection, useReadContract, useSwitchChain, useWatchAsset } from "wagmi";
import { formatEther } from "viem";
import type { Hex } from "@ethcm/api";
import { ConnectButton, shortAddress, useWallet } from "@/components/live/connect";
import { Copy } from "@/components/live/copy";
import { Bar, Dot, Icon, Screen } from "@/components/soi";
import { deviceStorage, keyFor } from "@/lib/account/session";
import { ethSepoliaTxUrl, txUrl } from "@/lib/live/chain";
import { useAction } from "@/lib/live/booking/use-action";
import {
  convertBridge,
  ethBridgeCall,
  formatMoney,
  MAX_BRIDGE_ETH_WEI,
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
const PENDING_KEY = "tusd-bridge-pending";

const ETH_STEP = 100_000_000_000_000n; // 0.0001 ETH: compact, roughly $0.30 at $3,000/ETH
const trim = (value: string) => value.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") || "0";
type CodedError = { code?: unknown; message?: unknown };
const coded = (error: unknown): CodedError | null => (error && typeof error === "object" ? error as CodedError : null);
const VISIBLE_CODES = new Set([
  "OVER_CAP", "NOT_ALLOWED", "BUSY", "UNAUTHENTICATED", "EMAIL_NOT_VERIFIED", "APP_NOT_VERIFIED", "INVALID_ACCOUNT",
]);
const apiMessage = (error: unknown, fallback: string) => {
  const e = coded(error);
  return e && VISIBLE_CODES.has(String(e.code)) && typeof e.message === "string" ? e.message : fallback;
};

// Kept with the account, so a shared browser never resumes another person's bridge.
function readPendingRaw(): string | null {
  try {
    const scoped = deviceStorage()?.getItem(PENDING_KEY) ?? null;
    if (scoped) return scoped;
    const legacy = localStorage.getItem(PENDING_KEY);
    if (!legacy) return null;
    deviceStorage()?.setItem(PENDING_KEY, legacy);
    localStorage.removeItem(PENDING_KEY);
    return legacy;
  } catch {
    return null;
  }
}
function savePendingRaw(value: string) {
  try {
    deviceStorage()?.setItem(PENDING_KEY, value);
  } catch {
    // Storage can be unavailable in privacy modes; the page still works while open.
  }
}
function clearPendingRaw() {
  try {
    localStorage.removeItem(keyFor(PENDING_KEY));
    localStorage.removeItem(PENDING_KEY);
  } catch {
    // Nothing else to clear.
  }
}

const ethText = (wei: bigint | undefined) => (wei === undefined ? "…" : `${formatMoney(wei, 18, 4)} ETH`);
const tusdText = (raw: bigint | string | undefined) =>
  raw === undefined ? "…" : `${formatMoney(BigInt(raw), 6, 2)} tUSD`;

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
  const { chainId } = useConnection();
  const { mutateAsync: switchChainAsync } = useSwitchChain();
  const addToken = useWatchAsset();
  const [amountText, setAmountText] = useState("");
  const [notice, setNotice] = useState<string>();
  const [checkingQuote, setCheckingQuote] = useState(false);
  const [pending, setPending] = useState<{ sourceTx: Hex; ethWei: string; startedAt: number }>();
  const [pendingProblem, setPendingProblem] = useState<string>();
  const [pollRound, setPollRound] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [tokenBusy, setTokenBusy] = useState(false);
  const [tokenNote, setTokenNote] = useState<{ ok: boolean; text: string }>();
  const [last, setLast] = useState<{ sourceTx: Hex; payoutTxHash: Hex; ethWei: bigint; tusdOut: string; seconds: number }>();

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

  // Keep polling the same bridge payout after a page reload so a paid request is never lost.
  useEffect(() => {
    const raw = readPendingRaw();
    if (!raw) return;
    try {
      const saved = JSON.parse(raw) as { sourceTx?: unknown; ethWei?: unknown; startedAt?: unknown };
      if (
        typeof saved.sourceTx === "string" && /^0x[0-9a-fA-F]{64}$/.test(saved.sourceTx)
        && typeof saved.ethWei === "string" && /^\d{1,30}$/.test(saved.ethWei)
      ) {
        const sourceTx = saved.sourceTx as Hex;
        const startedAt = typeof saved.startedAt === "number" && Number.isFinite(saved.startedAt) && saved.startedAt <= Date.now()
          ? saved.startedAt
          : Date.now();
        setPending((current) => current ?? { sourceTx, ethWei: saved.ethWei as string, startedAt });
      }
    } catch {
      // A corrupt pending record is ignored; the live page still works.
    }
  }, []);

  const addTusdToWallet = async () => {
    if (!address || tokenBusy) return;
    setTokenNote(undefined);
    setTokenBusy(true);
    try {
      if (chainId !== TUSD_CHAIN_ID) await switchChainAsync({ chainId: TUSD_CHAIN_ID });
      const added = await addToken.mutateAsync({
        type: "ERC20",
        options: { address: TUSD_ADDRESS, symbol: "tUSD", decimals: 6 },
      });
      setTokenNote(added
        ? { ok: true, text: "tUSD added to your wallet. If you do not see it, enable tUSD in your wallet's token list." }
        : { ok: false, text: `Your wallet did not add tUSD. Add token ${TUSD_ADDRESS} on Optimism Sepolia with 6 decimals.` });
    } catch {
      setTokenNote({ ok: false, text: `Could not add tUSD automatically. Add token ${TUSD_ADDRESS} on Optimism Sepolia with 6 decimals.` });
    } finally {
      setTokenBusy(false);
    }
  };

  // Tick the elapsed-seconds timer while a bridge is processing.
  useEffect(() => {
    if (!pending) return;
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [pending?.sourceTx]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ask the backend to credit tUSD once the source transaction is mined. It is idempotent, so
  // polling the same transaction is safe; if the operator has no float yet it waits for the ETH.
  useEffect(() => {
    if (!pending) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      let failed = false;
      try {
        const credited = await convertBridge(pending.sourceTx);
        if (stopped) return;
        if (credited.status === "paid" && credited.payoutTxHash && credited.tusdOut) {
          setPending(undefined);
          setPendingProblem(undefined);
          clearPendingRaw();
          setLast({
            sourceTx: pending.sourceTx,
            payoutTxHash: credited.payoutTxHash,
            ethWei: BigInt(credited.ethWei),
            tusdOut: credited.tusdOut,
            seconds: Math.max(0, Math.round((Date.now() - pending.startedAt) / 1000)),
          });
          refresh();
          return;
        }
      } catch (error) {
        if (stopped) return;
        const failure = coded(error);
        const code = String(failure?.code ?? "");
        const words = String(failure?.message ?? "").toLowerCase();
        // These can clear up after the person signs in again, completes the check, or the pause ends.
        const waitsForPerson = code === "UNAUTHENTICATED" || code === "EMAIL_NOT_VERIFIED" || code === "APP_NOT_VERIFIED"
          || (code === "NOT_ALLOWED" && (words.includes("paused") || words.includes("traveller check")));
        if (waitsForPerson) {
          // Keep the request so the payment is not lost; stop the timer and let them retry.
          setPendingProblem(apiMessage(error, "Sign in again, then check this bridge again."));
          return;
        }
        const refused = code === "OVER_CAP" || code === "NOT_ALLOWED" || code === "INVALID_ACCOUNT";
        if (refused) {
          // A permanent refusal for this transaction: stop instead of polling forever.
          setPending(undefined);
          setPendingProblem(undefined);
          clearPendingRaw();
          setNotice(apiMessage(error, code === "OVER_CAP" ? "Daily bridge limit reached." : "This bridge transaction could not be converted."));
          return;
        }
        // Keep the Processing state; transient backend/RPC errors retry silently.
        failed = true;
      }
      timer = setTimeout(() => { void poll(); }, failed ? 5_000 : POLL_MS);
    };
    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [pending?.sourceTx, pollRound]); // eslint-disable-line react-hooks/exhaustive-deps

  const ethWei = parseEthInput(amountText);
  const bridgeQuote = useQuery({
    queryKey: ["eth-bridge-quote", ethWei?.toString() ?? "none", address ?? ""],
    queryFn: ({ signal }) => quoteEthBridge(ethWei as bigint, address, signal),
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
    && BigInt(tusdQuote.data.tusdOut) > 0n && !shortGas && !busy;
  const label = bridgeSend.busy === "wallet" ? "Confirm in your wallet"
    : bridgeSend.busy === "mining" ? "Bridging…"
    : bridgeSend.busy === "checking" || checkingQuote ? "Checking…"
    : pending ? "Processing…"
    : "Bridge & Convert";

  const elapsedSeconds = pending ? Math.max(0, Math.floor((now - pending.startedAt) / 1000)) : 0;

  const setMax = () => {
    if (source.eth === undefined) return;
    const fee = bridgeFee ?? 0n;
    const available = source.eth > SOURCE_GAS_RESERVE + fee ? source.eth - SOURCE_GAS_RESERVE - fee : 0n;
    const max = available < MAX_BRIDGE_ETH_WEI ? available : MAX_BRIDGE_ETH_WEI;
    if (max > 0n) setAmountText(trim(formatEther(max >= ETH_STEP ? (max / ETH_STEP) * ETH_STEP : max)));
  };

  const bridge = async () => {
    if (!canBridge || ethWei === null || !address || !bridgeQuote.data || !tusdQuote.data) return;
    setNotice(undefined);
    setLast(undefined);
    setPendingProblem(undefined);
    bridgeSend.reset();
    setCheckingQuote(true);
    try {
      let fresh: EthBridgeQuote;
      let freshTusd: Awaited<ReturnType<typeof quoteBridge>>;
      try {
        [fresh, freshTusd] = await Promise.all([
          quoteEthBridge(ethWei, address),
          quoteBridge(ethWei),
        ]);
      } catch (error) {
        setNotice(apiMessage(error, "Could not refresh the quote. Try again."));
        return;
      }
      if (
        fresh.totalValueWei !== bridgeQuote.data.totalValueWei
        || freshTusd.tusdOut !== tusdQuote.data.tusdOut
        || freshTusd.tusdPerEth !== tusdQuote.data.tusdPerEth
      ) {
        void bridgeQuote.refetch();
        void tusdQuote.refetch();
        setNotice("The quote changed. Check the new numbers and try again.");
        return;
      }
      if (BigInt(freshTusd.tusdOut) <= 0n) {
        setNotice("Too small to convert to tUSD. Enter a larger amount.");
        return;
      }
      const outcome = await bridgeSend.run(ethBridgeCall(fresh, address));
      if (outcome?.kind === "done") {
        setAmountText("");
        const startedAt = Date.now();
        const next = { sourceTx: outcome.hash, ethWei: ethWei.toString(), startedAt };
        setNow(startedAt);
        setPending(next);
        savePendingRaw(JSON.stringify(next));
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
        <header className="bridge-head">
          <h1>Bridge &amp; Convert<Dot /></h1>
          <p>Sepolia ETH → Optimism Sepolia tUSD</p>
        </header>

        <section className="bridge-card" aria-label="Bridge and convert">
          <div className="bridge-wallet">
            {!ready ? <p role="status">Checking your wallet…</p> : !address ? (
              <><p>Connect a wallet to continue.</p><ConnectButton className="btn ink">Connect wallet</ConnectButton></>
            ) : (
              <>
                <span className="bridge-account">
                  <span className="mono" title={address}>{shortAddress(address)}</span>
                  <Copy text={address} label="Copy address" iconOnly className="bridge-icon" />
                  <button type="button" className="bridge-icon" aria-label="Refresh balances" title="Refresh balances" onClick={refresh}><Icon name="again" /></button>
                </span>
                <button type="button" className="bridge-token" onClick={() => void addTusdToWallet()} disabled={!address || tokenBusy}
                  title="Adds tUSD on Optimism Sepolia; your wallet may ask to switch networks">
                  {tokenBusy ? "Adding…" : "+ Add tUSD"}
                </button>
              </>
            )}
            {tokenNote && (
              <p className={tokenNote.ok ? "bridge-ok bridge-token-note" : "bridge-problem bridge-token-note"} role={tokenNote.ok ? "status" : "alert"}>
                {tokenNote.text}
              </p>
            )}
          </div>

          {address && (
            <dl className="bridge-balances">
              <div><dt>Ethereum Sepolia</dt><dd>{ethText(source.eth)}</dd></div>
              <div><dt>Optimism Sepolia</dt><dd>{tusd.data === undefined ? "…" : tusdText(tusd.data)}</dd></div>
            </dl>
          )}

          {address && !source.rightChain && (
            <div className="bridge-switch">
              <p>Wallet is on another network.</p>
              <button type="button" className="btn ink small" onClick={() => void source.switchChain()}>Switch to Sepolia</button>
            </div>
          )}

          <div className="bridge-field">
            <div className="bridge-field-head">
              <label htmlFor="bridge-amount">You send</label>
              <span>Ethereum Sepolia</span>
            </div>
            <div className="bridge-amount">
              <input id="bridge-amount" value={amountText}
                onChange={(event) => { setAmountText(event.target.value); setNotice(undefined); setLast(undefined); bridgeSend.reset(); }}
                placeholder="0.0002" inputMode="decimal" autoComplete="off" spellCheck={false} disabled={busy} />
              <span className="bridge-unit">ETH</span>
              <button type="button" onClick={setMax} disabled={!source.eth || busy}>Max</button>
            </div>
            {invalid && <p className="bridge-problem" role="alert">Enter an amount above 0, up to 0.01 ETH.</p>}
            {shortGas && <p className="bridge-problem">Not enough Sepolia ETH for the amount plus gas.</p>}
          </div>

          {ethWei !== null && (
            <div className="bridge-summary" aria-live="polite">
              {bridgeQuote.isError && !bridgeReady ? <p className="bridge-problem">{apiMessage(bridgeQuote.error, "Could not get a bridge quote. Try again.")}</p>
                : tusdQuote.isError && !tusdReady ? <p className="bridge-problem">{apiMessage(tusdQuote.error, "Could not get a tUSD quote. Try again.")}</p>
                : !bridgeReady || !tusdReady ? <p>Checking…</p>
                : bridgeQuote.data && tusdQuote.data && bridgeFee !== undefined && bridgeTotal !== undefined ? (
                  <>
                    <div className="bridge-receive"><span>You receive</span><b>{tusdText(tusdQuote.data.tusdOut)}</b></div>
                    <p>Fee {ethText(bridgeFee)} · Total {ethText(bridgeTotal)}</p>
                  </>
                ) : <p>Checking…</p>}
            </div>
          )}

          <button type="button" className="btn go wide" disabled={!canBridge} aria-busy={busy} onClick={() => void bridge()}>{label}</button>
          {notice && <p className="bridge-problem" role="alert">{notice}</p>}
          <BridgeFailure outcome={bridgeSend.outcome} hash={bridgeSend.hash} />

          {pending && (
            <div className="bridge-status bridge-processing" role="status" aria-live="polite">
              <div className="bridge-processing-head">
                <b>Processing</b>
                <span>{Math.round(elapsedSeconds)}s</span>
              </div>
              <div className="bridge-progress" aria-hidden="true"><i /></div>
              {pendingProblem && (
                <>
                  <p className="bridge-problem" role="alert">{pendingProblem}</p>
                  <button
                    type="button"
                    className="btn line small"
                    onClick={() => { setPendingProblem(undefined); setPollRound((round) => round + 1); }}
                  >
                    Check again
                  </button>
                </>
              )}
            </div>
          )}

          {last && !pending && (
            <div className="bridge-status" role="status">
              <p><b>Received {tusdText(last.tusdOut)} in {last.seconds}s</b></p>
              <p className="bridge-small">For {ethText(last.ethWei)} on Sepolia · <a href={txUrl(last.payoutTxHash)} target="_blank" rel="noreferrer">tUSD tx <Icon name="out" /></a> · <a href={ethSepoliaTxUrl(last.sourceTx)} target="_blank" rel="noreferrer">Bridge tx <Icon name="out" /></a></p>
            </div>
          )}
        </section>

        <p className="bridge-foot">Testnet only · tUSD has no real value · <a href={`https://sepolia-optimism.etherscan.io/address/${TUSD_ADDRESS}`} target="_blank" rel="noreferrer">Token contract <Icon name="out" /></a></p>
      </main>
    </Screen>
  );
}
