"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import type { Hex } from "@ethcm/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatUnits } from "viem";
import { useConfig, useReadContract } from "wagmi";
import { getConnection, getPublicClient } from "wagmi/actions";
import { Bar, Dot, Icon, Note, Screen } from "@/components/soi";
import { USDC_ABI } from "@/lib/live/abi";
import type { Outcome } from "@/lib/live/booking/action";
import { useAction, type Busy } from "@/lib/live/booking/use-action";
import { reasonWords } from "@/lib/live/booking/words";
import { amountProblem, feeFor, MAX_AMOUNT, MIN_AMOUNT, parseUsdc, stillCovers, type AmountProblem } from "@/lib/live/bridge/amounts";
import { approveCall, receiveCall, sendCall } from "@/lib/live/bridge/calls";
import { fetchFee } from "@/lib/live/bridge/circle";
import { otherSide, SIDES, TOKEN_MESSENGER, type Side } from "@/lib/live/bridge/routes";
import { MIN_ETH, nextStep } from "@/lib/live/bridge/step";
import { getServerTransfers, getTransfer, getTransfers, isOpen, removeTransfer, saveTransfer, subscribeTransfers, type Transfer } from "@/lib/live/bridge/store";
import { useTrack } from "@/lib/live/bridge/use-track";
import { useNow } from "@/lib/live/use-now";
import { format } from "@/lib/tokens";
import { ConnectButton, shortAddress, useWallet } from "./connect";
import { NetCoin } from "./net-coin";
import "@/app/move/move.css";

const ALLOWANCE_WAIT_MS = 30_000;
/** When the person may give up: the wallet never answered, or Circle never saw what it sent. */
const GIVE_UP_MS = { looking: 2 * 60_000, sent: 10 * 60_000 };

const NETWORKS = { optimism: { name: "Optimism", use: "Quick Pay" }, arbitrum: { name: "Arbitrum", use: "Bookings" } } as const;

const exact = (micro: bigint) => `${formatUnits(micro, 6)} USDC`;
/** Rounded up to three places, so a charge is never shown as less than it is. */
const feeShown = (micro: bigint) => {
  const thousandths = (micro + 999n) / 1000n;
  return `${thousandths / 1000n}.${String(thousandths % 1000n).padStart(3, "0")}`;
};
const busyWords = (busy: Busy | undefined, mining: string) => (busy === "wallet" ? "Confirm in your wallet" : busy === "mining" ? mining : "Checking");
/** Lets the stylesheet shrink a long number to the room it has. */
const fit = (text: string) => ({ "--chars": Math.max(text.length, 4) }) as CSSProperties;

export function MoveScreen() {
  return (
    <Screen className="move">
      <Bar title="Move USDC" back="/wallet" here="wallet" />
      <main>
        <h1>Move USDC<Dot /></h1>
        <p>Shops take USDC on Optimism. Bookings take it on Arbitrum.</p>
        <Suspense fallback={<div className="move-card move-wait"><p role="status">Loading…</p></div>}><Move /></Suspense>
        <p className="move-small">Test money with no value. Circle, the company behind USDC, moves it. We never hold it.</p>
      </main>
    </Screen>
  );
}

/** What to say after a transaction that did not simply succeed. */
function OutcomeLine({ outcome, txUrl, network }: { outcome?: Outcome; txUrl: (hash: Hex) => string; network: string }) {
  if (!outcome || outcome.kind === "done") return null;
  return (
    <p className="move-problem" role="alert">
      {outcome.kind === "declined" ? "You declined in your wallet. Nothing was sent."
        : outcome.kind === "refused" ? `It did not go through. ${reasonWords(outcome.reason, network)}`
        : "We could not confirm it. It may have been sent, and we are checking."}
      {outcome.kind !== "declined" && outcome.hash && <> <a className="move-link" href={txUrl(outcome.hash)} target="_blank" rel="noreferrer">View the transaction <Icon name="out" /></a></>}
    </p>
  );
}

function Move() {
  const wanted: Side = useSearchParams().get("to") === "optimism" ? "optimism" : "arbitrum";
  const [picked, setPicked] = useState<{ wanted: Side; to: Side }>();
  const to = picked?.wanted === wanted ? picked.to : wanted;
  const wallets = { optimism: useWallet("quickpay"), arbitrum: useWallet("booking") };
  const { address, ready } = wallets.optimism;
  const transfers = useSyncExternalStore(subscribeTransfers, getTransfers, getServerTransfers);
  // Here and not in the form, which gives way to the tracker while the wallet is still asking.
  const send = useAction();
  const [sending, setSending] = useState<string>();
  const [unsaved, setUnsaved] = useState(false);

  const own = (t: Transfer) => t.owner.toLowerCase() === address?.toLowerCase();
  const mine = transfers.find((t) => own(t) && isOpen(t)) ?? transfers.find((t) => own(t) && !t.closed);
  const others = ready ? transfers.filter((t) => !own(t) && isOpen(t)) : [];
  const refresh = useCallback(() => {
    void wallets.optimism.refresh();
    void wallets.arbitrum.refresh();
  }, [wallets.optimism.refresh, wallets.arbitrum.refresh]); // eslint-disable-line react-hooks/exhaustive-deps
  // Coming back from a faucet tab should show what arrived.
  useEffect(() => {
    const shown = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  }, [refresh]);
  // Kept here so that connecting a wallet, or a declined one, does not empty the field.
  const [text, setText] = useState("");

  const tracker = (t: Transfer) => (
    <Tracker key={t.id} transfer={t} wallet={wallets[otherSide(t.from)]} sending={t.id === sending && !!send.busy} onArrived={refresh} onMore={() => setText("")} />
  );

  // Kept after the form has given way, or a declined wallet would leave no word.
  const said = !send.busy && send.outcome && send.outcome.kind !== "done"
    ? <OutcomeLine outcome={send.outcome} txUrl={SIDES[otherSide(to)].txUrl} network={SIDES[otherSide(to)].name} />
    : null;

  return (
    <>
      {unsaved && <Note icon="alert" loud>This browser could not save the transfer. Keep this page open until it arrives.</Note>}
      {mine ? <>{tracker(mine)}{said}</>
        : <Form key={address ?? "none"} to={to} onTo={(next) => setPicked({ wanted, to: next })} wallet={wallets[otherSide(to)]} text={text} onText={setText}
            send={send} said={said} onAsked={(id, saved) => { setSending(id); setUnsaved(!saved); }} />}
      {others.map(tracker)}
    </>
  );
}

function problemWords(problem: AmountProblem, balance: bigint) {
  if (problem === "low") return `Move at least ${formatUnits(MIN_AMOUNT, 6)} USDC.`;
  if (problem === "high") return `Move at most ${formatUnits(MAX_AMOUNT, 6)} USDC at a time.`;
  if (problem === "fee") return "Too small: the amount must be more than twice the fee.";
  return `You have only ${format(balance, "USDC")} test USDC here.`;
}

function Form({ to, onTo, wallet, text, onText, send, said, onAsked }: {
  to: Side; onTo: (to: Side) => void; wallet: ReturnType<typeof useWallet>; text: string; onText: (text: string) => void;
  send: ReturnType<typeof useAction>; said: ReactNode; onAsked: (id: string, saved: boolean) => void;
}) {
  const from = otherSide(to);
  const source = SIDES[from];
  const config = useConfig();
  const queries = useQueryClient();
  const allow = useAction();
  const [notice, setNotice] = useState<string>();
  const [starting, setStarting] = useState(false);
  // State alone lets a second tap in before the button redraws.
  const working = useRef(false);
  const [approved, setApproved] = useState<{ from: Side; amount: bigint }>();
  const [stayed, setStayed] = useState(false);
  const [turns, setTurns] = useState(0);
  const { address: owner } = wallet;

  const feeKey = ["move-fee", from];
  const fee = useQuery({ queryKey: feeKey, queryFn: () => fetchFee(from), staleTime: 30_000, refetchInterval: 60_000, retry: 1 });
  const allowance = useReadContract({ address: source.usdc, abi: USDC_ABI, functionName: "allowance", args: owner && [owner, TOKEN_MESSENGER], chainId: source.chainId, query: { enabled: !!owner } });

  const amount = parseUsdc(text);
  const maxFee = amount !== null && fee.data ? feeFor(amount, fee.data) : undefined;
  const problem = amount !== null && maxFee !== undefined && wallet.usdc !== undefined ? amountProblem(amount, maxFee, wallet.usdc) : undefined;
  // A price can be shown before the balance is known, or when it is too small.
  const quote = amount !== null && maxFee !== undefined && amount >= MIN_AMOUNT && amount <= MAX_AMOUNT && amount > 2n * maxFee
    ? { fee: maxFee, receive: amount - maxFee } : undefined;
  const allowed = amount === null || allowance.data === undefined ? undefined
    : allowance.data >= amount || (approved?.from === from && approved.amount >= amount);
  const busy = starting || !!send.busy || !!allow.busy;
  const stage = send.busy ?? allow.busy;
  const step = nextStep({
    busy, ready: wallet.ready, connected: !!owner, rightChain: wallet.rightChain, amount,
    readFailed: wallet.failed || allowance.isError, fee: maxFee, feeFailed: fee.isError, usdc: wallet.usdc, eth: wallet.eth, allowed,
  });

  const act = async (work: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setStarting(true);
    setNotice(undefined);
    send.reset();
    allow.reset();
    try {
      await work();
    } finally {
      working.current = false;
      setStarting(false);
    }
  };

  const clear = () => { setNotice(undefined); setStayed(false); send.reset(); allow.reset(); };
  const flip = () => { clear(); setTurns(turns + 1); onTo(from); };

  const approve = () => act(async () => {
    if (amount === null) return;
    const outcome = await allow.run(approveCall(from, amount));
    if (outcome?.kind === "done") setApproved({ from, amount });
    void allowance.refetch();
  });

  const move = () => act(async () => {
    const client = getPublicClient(config, { chainId: source.chainId });
    if (!owner || amount === null || maxFee === undefined || !client) return;
    let startBlock: bigint;
    try {
      const latest = await fetchFee(from);
      if (!stillCovers(maxFee, amount, latest)) {
        queries.setQueryData(feeKey, latest);
        return setNotice("The fee went up. Check the new numbers, then tap again. Nothing was sent.");
      }
      startBlock = await client.getBlockNumber({ cacheTime: 0 });
    } catch {
      return setNotice("Could not check the fee or the network. Nothing was sent. Try again.");
    }
    // Another tab may have started one, and the wallet may have changed account meanwhile.
    if (getConnection(config).address !== owner || getTransfers().some((t) => isOpen(t) && t.owner.toLowerCase() === owner.toLowerCase())) return;
    const record: Transfer = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, owner, from, amount, maxFee, startBlock, createdAt: Date.now() };
    const keep = (hash: Hex) => saveTransfer({ ...(getTransfer(record.id) ?? record), hash });
    const outcome = await send.run(sendCall(record), {
      allowanceWaitMs: ALLOWANCE_WAIT_MS,
      onWallet: () => onAsked(record.id, saveTransfer(record)),
      onSent: keep,
    });
    // Declined or refused: the wallet or the chain says nothing moved.
    if (outcome?.kind === "declined" || outcome?.kind === "refused") removeTransfer(record.id);
    else if (outcome?.kind === "done") keep(outcome.hash);
  });

  const invalid = text !== "" && (amount === null || !!problem);
  const name = NETWORKS[from].name;
  // At most one line under the button.
  const line = stage === "wallet" ? <p>If your wallet app does not open, open it yourself.</p>
    : notice ? <p className="move-problem" role="alert">{notice}</p>
    : said ?? (allow.outcome && allow.outcome.kind !== "done" && !allow.busy ? <OutcomeLine outcome={allow.outcome} txUrl={source.txUrl} network={source.name} />
    : text !== "" && amount === null ? <p className="move-problem">Use digits and a dot, with at most 6 decimals.</p>
    : step === "switch" ? <p>{stayed ? `The network did not change. Switch to ${source.name} in your wallet.` : `This sends from ${source.name}, a test network.`}</p>
    : step === "short" || step === "change" ? <p className="move-problem">{problemWords(problem!, wallet.usdc!)}</p>
    : step === "gas" ? <p>The network fee is paid in ETH, not USDC.</p>
    : step === "reread" ? <p className="move-problem">Could not read your wallet. Nothing was sent.</p>
    : step === "refee" ? <p className="move-problem">Could not get Circle&apos;s fee. Nothing was sent.</p>
    : step === "allow" ? <p>Step 1 of 2: allow, then move.</p>
    : null);

  const button = (label: ReactNode, onClick?: () => void, spin = false) => (
    <button type="button" className="btn go wide" disabled={!onClick} aria-busy={spin || undefined} onClick={onClick}>
      {label}{spin && <span className="spin" aria-hidden />}
    </button>
  );
  const main = step === "connect" ? <ConnectButton />
    : step === "busy" ? button(busyWords(stage, "Waiting for the network"), undefined, true)
    : step === "starting" ? button("Checking your wallet", undefined, true)
    : step === "reading" ? button("Checking", undefined, true)
    : step === "amount" ? button("Enter an amount")
    : step === "switch" ? button(`Switch to ${name}`, async () => { clear(); setStayed(!(await wallet.switchChain())); })
    : step === "reread" ? button("Check again", () => { void wallet.refresh(); void allowance.refetch(); })
    : step === "refee" ? button("Try again", () => void fee.refetch())
    : step === "short" ? button("Not enough USDC")
    : step === "change" ? button("Change the amount")
    : step === "gas" ? <Link className="btn go wide" href={from === "optimism" ? "/top-up#gas" : "/top-up#bookings"}>Get test ETH first</Link>
    : step === "allow" ? button(`Allow ${exact(amount!)}`, approve)
    : button(`Move ${exact(amount!)}`, move);

  const network = (side: Side) => (
    <div className="move-net">
      <NetCoin side={side} />
      <p><b>{NETWORKS[side].name}</b><span>{NETWORKS[side].use}</span></p>
    </div>
  );
  const receive = quote ? format(quote.receive, "USDC") : "0";

  return (
    <div className="move-card">
      <div className="move-panel">
        <div className="move-top">
          <label htmlFor="move-amount">From<span className="sr"> {source.name}: test USDC to move</span></label>
          {owner && (
            <span className="move-balance">
              Balance {wallet.usdc === undefined ? "…" : format(wallet.usdc, "USDC")}
              {!!wallet.usdc && <button type="button" className="move-max" disabled={busy} onClick={() => { onText(formatUnits(wallet.usdc! < MAX_AMOUNT ? wallet.usdc! : MAX_AMOUNT, 6)); clear(); }}>Max</button>}
            </span>
          )}
        </div>
        <div className="move-row">
          <div className="move-number">
            <input id="move-amount" inputMode="decimal" autoComplete="off" placeholder="0" style={fit(text)} value={text} disabled={busy} aria-invalid={invalid} aria-describedby="move-line"
              onChange={(e) => { onText(e.target.value); clear(); }} />
          </div>
          {network(from)}
        </div>
      </div>
      <div className="move-seam">
        <button type="button" className="move-flip" aria-label="Swap direction" disabled={busy} style={{ "--turns": turns } as CSSProperties} onClick={flip}><Icon name="swap" /></button>
      </div>
      <div className="move-panel">
        <div className="move-top"><span>You receive</span></div>
        <div className="move-row">
          <div className="move-number"><output aria-live="polite" title={quote && exact(quote.receive)} data-empty={!quote || undefined} style={fit(receive)}>{receive}</output></div>
          {network(to)}
        </div>
      </div>
      <p className="move-fee">
        {quote && <><span title={`${exact(quote.fee)}`}>Circle&apos;s fee {feeShown(quote.fee)} USDC</span><span>Usually a few seconds</span></>}
      </p>
      {owner && wallet.usdc === 0n && <p className="move-none">No test USDC on {name} yet. <Link className="move-link" href="/top-up">Get some free</Link></p>}
      {main}
      <div className="move-line" id="move-line" aria-live="polite">{line}</div>
    </div>
  );
}

function Tracker({ transfer: t, wallet, sending, onArrived, onMore }: {
  transfer: Transfer; wallet: ReturnType<typeof useWallet>; sending: boolean; onArrived: () => void; onMore: () => void;
}) {
  const source = SIDES[t.from];
  const to = otherSide(t.from);
  const target = SIDES[to];
  const view = useTrack(t, onArrived);
  const finish = useAction();
  const now = useNow(!t.state);
  const [giving, setGiving] = useState(false);
  const [stayed, setStayed] = useState(false);
  const owner = wallet.address?.toLowerCase() === t.owner.toLowerCase();
  const receive = format(t.amount - t.maxFee, "USDC");
  const from = NETWORKS[t.from].name;
  const onto = NETWORKS[to].name;
  const { step } = view;

  const close = () => { const current = getTransfer(t.id); if (current) saveTransfer({ ...current, closed: true }); };
  const tx = (url: string, label: string) => <a className="move-link" href={url} target="_blank" rel="noreferrer">{label} <Icon name="out" /></a>;

  const arrived = step === "arrived";
  const over = arrived || step === "failed";
  const unsent = step === "looking";
  const mayGiveUp = !over && owner && !sending && (step === "looking" || step === "sent") && now - t.createdAt >= GIVE_UP_MS[step];
  const status = unsent ? (sending ? "Confirm in your wallet" : `Looking for it on ${from}`) : step === "moving" ? `Arriving on ${onto}` : "Circle is confirming";

  return (
    <div className="move-card move-journey">
      <div className="move-picture">
        {arrived ? <span className="move-tick"><Icon name="check" /></span>
          : over ? <span className="move-tick" data-failed><Icon name="alert" /></span>
          : (
            <>
              <p className="move-arriving"><b style={fit(receive)}>{receive}</b><span>USDC to {onto}</span></p>
              <div className="move-route" aria-hidden>
                <NetCoin side={t.from} />
                <span className="move-way"><i /></span>
                <NetCoin side={to} />
              </div>
            </>
          )}
      </div>
      <div className="move-status" role="status">
        {arrived ? <h2>{receive} USDC arrived on {onto}</h2>
          : over ? <h2>It did not go through</h2>
          : <b>{status}</b>}
      </div>
      {arrived && <p className="move-quiet">Test USDC, with no value.</p>}
      {step === "failed" && <p className="move-quiet">The network refused it. Your test USDC is still on {source.name}.</p>}
      {!over && <p className="move-quiet">{unsent ? `Moving ${exact(t.amount)} from ${from}.` : `You sent ${exact(t.amount)}.`}</p>}
      {!owner && <Note icon="wallet">Sent by {shortAddress(t.owner)}. Connect that wallet to do more than watch.</Note>}
      {!over && view.slow && <Note icon="clock">Slower than usual. It can take about 20 minutes. Your test USDC is safe.</Note>}
      {!over && view.offline && <Note icon="alert">Could not check just now. Trying again.</Note>}
      {unsent && !sending && <Note icon="alert" loud>We do not know yet whether your wallet sent this. Check your wallet&apos;s activity before you send anything again.</Note>}
      {!over && !unsent && <p className="move-quiet">You can leave this page. Come back to see it arrive.</p>}
      {arrived && <Link className="btn go wide" href={to === "arbitrum" ? "/bookings" : "/scan"}>{to === "arbitrum" ? "Book something" : "Scan to pay"} <Icon name="go" /></Link>}
      {step === "failed" && <button type="button" className="btn go wide" onClick={close}>Try again</button>}
      {arrived && <button type="button" className="btn line small" onClick={() => { onMore(); close(); }}>Move more</button>}
      <div className="move-links">
        {t.hash && tx(source.txUrl(t.hash), "View it leaving")}
        {view.mintHash && tx(target.txUrl(view.mintHash), "View it arriving")}
      </div>
      {mayGiveUp && (giving
        ? <>
            <p className="move-quiet">Only do this if your wallet shows no such transaction, or shows it as cancelled. Otherwise keep waiting.</p>
            <button type="button" className="btn line small" onClick={close}>Yes, stop looking</button>
          </>
        : <button type="button" className="move-link" onClick={() => setGiving(true)}>Stop looking</button>)}
      {!over && view.canFinish && view.message && view.attestation && (
        <div className="move-finish">
          <p><b>It is taking too long.</b> You can finish it yourself. This needs a little test ETH on {target.name}.</p>
          {owner && (!wallet.rightChain
            ? <>
                <button type="button" className="btn ink small" onClick={async () => { setStayed(false); setStayed(!(await wallet.switchChain())); }}>Switch to {onto}</button>
                <p role="status">{stayed ? `The network did not change. Switch to ${target.name} in your wallet.` : `Finishing happens on ${target.name}, a test network.`}</p>
              </>
            : wallet.eth !== undefined && wallet.eth < MIN_ETH
              ? <>
                  <p className="move-problem">You need a little test ETH on {target.name}. <Link className="move-link" href={to === "optimism" ? "/top-up#gas" : "/top-up#bookings"}>Get some free</Link></p>
                  <button type="button" className="btn line small" onClick={() => void wallet.refresh()}>Check again</button>
                </>
              : <button type="button" className="btn ink small" disabled={!!finish.busy} aria-busy={!!finish.busy}
                  onClick={() => void finish.run(receiveCall(to, view.message!, view.attestation!), {
                    onSent: (finishHash) => { const current = getTransfer(t.id); if (current) saveTransfer({ ...current, finishHash }); },
                  })}>
                  {finish.busy ? <>{busyWords(finish.busy, "Finishing")} <span className="spin" aria-hidden /></> : "Finish it yourself"}
                </button>)}
          {finish.busy === "wallet" && <p role="status">If your wallet app does not open, open it yourself.</p>}
          {finish.outcome?.kind === "refused" && finish.outcome.reason?.includes("Nonce already used")
            ? <p role="status">It may have arrived already. Checking.</p>
            : <OutcomeLine outcome={finish.outcome} txUrl={target.txUrl} network={target.name} />}
        </div>
      )}
    </div>
  );
}
