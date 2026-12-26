"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useRef, useState, useSyncExternalStore } from "react";
import type { Hex } from "@ethcm/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatUnits, parseEther } from "viem";
import { useConfig, useReadContract } from "wagmi";
import { getConnection, getPublicClient } from "wagmi/actions";
import { Icon, Note, Rows, Stopped, Track, type Step } from "@/components/soi";
import { USDC_ABI } from "@/lib/live/abi";
import { useAction } from "@/lib/live/booking/use-action";
import { amountProblem, feeFor, MAX_AMOUNT, MIN_AMOUNT, parseUsdc, type AmountProblem } from "@/lib/live/bridge/amounts";
import { approveCall, receiveCall, sendCall } from "@/lib/live/bridge/calls";
import { fetchFee } from "@/lib/live/bridge/circle";
import { otherSide, SIDES, TOKEN_MESSENGER, type Side } from "@/lib/live/bridge/routes";
import { getServerTransfers, getTransfer, getTransfers, isOpen, removeTransfer, saveTransfer, subscribeTransfers, type Transfer } from "@/lib/live/bridge/store";
import { useTrack } from "@/lib/live/bridge/use-track";
import { useNow } from "@/lib/live/use-now";
import { format } from "@/lib/tokens";
import { ActionNote } from "./booking/parts";
import { Gate } from "./booking/send";
import { ConnectButton, shortAddress, useWallet } from "./connect";

const MIN_ETH = parseEther("0.0001");
const ALLOWANCE_WAIT_MS = 30_000;
/** When the person may give up: the wallet never answered, or Circle never saw what it sent. */
const GIVE_UP_MS = { looking: 2 * 60_000, sent: 10 * 60_000 };

const exact = (micro: bigint) => `${formatUnits(micro, 6)} USDC`;

export function Bridge() {
  return (
    <div className="after" id="move">
      <h2>Move USDC</h2>
      <p>Moves your test USDC between the two test networks, to your own address. Moved by Circle. It has no value.</p>
      <Suspense fallback={<p role="status">Loading…</p>}><Move /></Suspense>
    </div>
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

  const tracker = (t: Transfer) => (
    <Tracker key={t.id} transfer={t} wallet={wallets[otherSide(t.from)]} sending={t.id === sending && !!send.busy} onArrived={refresh} />
  );

  return (
    <>
      {others.map(tracker)}
      {unsaved && <Note icon="alert" loud>This browser could not save the transfer. Keep this page open until it arrives.</Note>}
      {mine ? tracker(mine)
        : !ready ? <p role="status">Checking your wallet…</p>
        : !address ? <ConnectButton />
        : <Form key={`${address}-${to}`} owner={address} to={to} onTo={(next) => setPicked({ wanted, to: next })} wallet={wallets[otherSide(to)]}
            send={send} onAsked={(id, saved) => { setSending(id); setUnsaved(!saved); }} />}
      {/* Kept after the form has given way, or a declined wallet would leave no word. */}
      {!send.busy && <ActionNote outcome={send.outcome} txUrl={SIDES[otherSide(to)].txUrl} network={SIDES[otherSide(to)].name} />}
    </>
  );
}

function problemWords(problem: AmountProblem, balance: bigint) {
  if (problem === "low") return `Move at least ${formatUnits(MIN_AMOUNT, 6)} USDC.`;
  if (problem === "high") return `Move at most ${formatUnits(MAX_AMOUNT, 6)} USDC at a time.`;
  if (problem === "fee") return "Too small: the amount must be more than twice the fee.";
  return `You have only ${format(balance, "USDC")} test USDC here.`;
}

function Form({ owner, to, onTo, wallet, send, onAsked }: {
  owner: Hex; to: Side; onTo: (to: Side) => void; wallet: ReturnType<typeof useWallet>;
  send: ReturnType<typeof useAction>; onAsked: (id: string, saved: boolean) => void;
}) {
  const from = otherSide(to);
  const source = SIDES[from];
  const config = useConfig();
  const queries = useQueryClient();
  const allow = useAction();
  const [text, setText] = useState("");
  const [notice, setNotice] = useState<string>();
  const [starting, setStarting] = useState(false);
  // State alone lets a second tap in before the button redraws.
  const working = useRef(false);
  const [approved, setApproved] = useState<bigint>();

  const feeKey = ["move-fee", from];
  const fee = useQuery({ queryKey: feeKey, queryFn: () => fetchFee(from), staleTime: 30_000, refetchInterval: 60_000, retry: 1 });
  const allowance = useReadContract({ address: source.usdc, abi: USDC_ABI, functionName: "allowance", args: [owner, TOKEN_MESSENGER], chainId: source.chainId });

  const amount = parseUsdc(text);
  const maxFee = amount !== null && fee.data ? feeFor(amount, fee.data) : undefined;
  const problem = amount !== null && maxFee !== undefined && wallet.usdc !== undefined ? amountProblem(amount, maxFee, wallet.usdc) : undefined;
  const ok = amount !== null && maxFee !== undefined && wallet.usdc !== undefined && !problem;
  const allowed = amount !== null && ((allowance.data !== undefined && allowance.data >= amount) || (approved !== undefined && approved >= amount));
  const busy = starting || !!send.busy || !!allow.busy;

  const act = async (work: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setStarting(true);
    setNotice(undefined);
    send.reset();
    try {
      await work();
    } finally {
      working.current = false;
      setStarting(false);
    }
  };

  const approve = () => act(async () => {
    if (amount === null) return;
    const outcome = await allow.run(approveCall(from, amount));
    if (outcome?.kind === "done") setApproved(amount);
    void allowance.refetch();
  });

  const move = () => act(async () => {
    const client = getPublicClient(config, { chainId: source.chainId });
    if (amount === null || maxFee === undefined || !client) return;
    let startBlock: bigint;
    try {
      const latest = await fetchFee(from);
      queries.setQueryData(feeKey, latest);
      if (feeFor(amount, latest) > maxFee) return setNotice("The fee went up. Check the new numbers, then tap again. Nothing was sent.");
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

  return (
    <>
      <div className="pair" role="group" aria-label="Direction">
        {(["arbitrum", "optimism"] as const).map((side) => (
          <button key={side} type="button" className={`btn small ${side === to ? "ink" : "line"}`} aria-pressed={side === to} disabled={busy} onClick={() => onTo(side)}>
            To {side === "arbitrum" ? "Arbitrum" : "Optimism"}
          </button>
        ))}
      </div>
      <Note icon="wallet"><span aria-live="polite">You have <b>{wallet.usdc === undefined ? "…" : format(wallet.usdc, "USDC")} test USDC</b> on {source.name}.</span></Note>
      <label className="field">
        <span>Test USDC to move</span>
        <input inputMode="decimal" autoComplete="off" value={text} disabled={busy} onChange={(e) => { setText(e.target.value); setNotice(undefined); }} aria-invalid={text !== "" && (amount === null || !!problem)} data-valid={ok || undefined} />
        {text !== "" && amount === null ? <small data-over>Use digits and a dot, with at most 6 decimals.</small>
          : problem ? <small data-over>{problemWords(problem, wallet.usdc!)}</small>
          : <small>From {formatUnits(MIN_AMOUNT, 6)} to {formatUnits(MAX_AMOUNT, 6)} USDC.</small>}
      </label>
      {fee.isError && !fee.data && <Stopped title="Could not get Circle's fee" action={<button type="button" className="btn ink" onClick={() => void fee.refetch()}>Try again</button>}>Nothing was sent.</Stopped>}
      {ok && <Rows rows={[
        ["wallet", "You send", exact(amount)],
        ["fee", "Circle's fee", exact(maxFee)],
        ["check", "You receive", exact(amount - maxFee)],
      ]} />}
      {notice && <p className="note" data-loud role="alert"><Icon name="alert" /><span>{notice}</span></p>}
      {!allow.busy && <ActionNote outcome={allow.outcome} txUrl={source.txUrl} network={source.name} />}
      <Gate wallet={wallet} network={source.name} why={`This sends from ${source.name}, a test network.`}>
        {wallet.failed ? <Stopped title="Could not read your wallet" action={<button type="button" className="btn ink" onClick={() => void wallet.refresh()}>Check again</button>}>Nothing was sent.</Stopped>
          : wallet.eth !== undefined && wallet.eth < MIN_ETH ? <Stopped title={`You need a little test ETH on ${source.name}`} action={<button type="button" className="btn line" onClick={() => void wallet.refresh()}>Check again</button>}>The network fee is paid in ETH, not USDC. Get some from the faucets on this page.</Stopped>
          : <button type="button" className="btn go wide" disabled={!ok || busy || wallet.eth === undefined || allowance.data === undefined} aria-busy={busy} onClick={allowed ? move : approve}>
              {busy ? <>{(send.busy ?? allow.busy) === "wallet" ? "Confirm in your wallet" : (send.busy ?? allow.busy) === "mining" ? "Waiting for the network" : "Checking"} <span className="spin" aria-hidden /></>
                : <>{allowed ? "Move" : "Allow"} {ok ? `${formatUnits(amount, 6)} USDC` : "USDC"} <Icon name="go" /></>}
            </button>}
      </Gate>
      {(send.busy ?? allow.busy) === "wallet" && <p className="bk-under" role="status">If your wallet app does not open, open it yourself.</p>}
      {!busy && !allowed && ok && <p className="bk-under">Two steps: first allow the USDC, then move it.</p>}
    </>
  );
}

function Tracker({ transfer: t, wallet, sending, onArrived }: {
  transfer: Transfer; wallet: ReturnType<typeof useWallet>; sending: boolean; onArrived: () => void;
}) {
  const source = SIDES[t.from];
  const to = otherSide(t.from);
  const target = SIDES[to];
  const view = useTrack(t, onArrived);
  const finish = useAction();
  const now = useNow(!t.state);
  const [giving, setGiving] = useState(false);
  const owner = wallet.address?.toLowerCase() === t.owner.toLowerCase();
  const receive = exact(t.amount - t.maxFee);
  const { step } = view;

  const tx = (url: string, label: string) => <a className="btn line wide" href={url} target="_blank" rel="noreferrer">{label} <Icon name="out" /></a>;
  const close = () => { const current = getTransfer(t.id); if (current) saveTransfer({ ...current, closed: true }); };
  const links = <>
    {t.hash && tx(source.txUrl(t.hash), "View it leaving")}
    {view.mintHash && tx(target.txUrl(view.mintHash), "View it arriving")}
  </>;

  if (step === "arrived" || step === "failed") return (
    <div className="after" role="status">
      <h3>{step === "arrived" ? `${receive} arrived on ${target.name}` : "It did not go through"}</h3>
      <p>{step === "arrived" ? "Test USDC, with no value." : `The network refused it. Your test USDC is still on ${source.name}.`}</p>
      {links}
      <button type="button" className="btn ink wide" onClick={close}>{step === "arrived" ? "Done" : "Try again"}</button>
    </div>
  );

  const unsent = step === "looking";
  const mayGiveUp = owner && !sending && (step === "looking" || step === "sent") && now - t.createdAt >= GIVE_UP_MS[step];
  const circle = step === "moving" ? "done" : unsent ? "next" : "now";
  const steps: Step[] = [
    { title: `Leaves ${source.name}`, state: unsent ? "now" : "done", note: !unsent ? "Sent" : sending ? "Confirm in your wallet" : "Looking for it on the network" },
    { title: "Circle confirms", state: circle, note: circle === "now" ? "Usually a few seconds" : undefined },
    { title: `Arrives on ${target.name}`, state: step === "moving" ? "now" : "next", note: `You get ${receive}` },
  ];

  return (
    <div className="after">
      <h3>Moving {exact(t.amount)} to {target.name}</h3>
      {!owner && <Note icon="wallet">Sent by {shortAddress(t.owner)}. Connect that wallet to do more than watch.</Note>}
      <div role="status"><Track steps={steps} /></div>
      {view.slow && <Note icon="clock">Slower than usual. It can take about 20 minutes. Your test USDC is safe.</Note>}
      {view.offline && <Note icon="alert">Could not check just now. Trying again.</Note>}
      {unsent && !sending && <Note icon="alert" loud>We do not know yet whether your wallet sent this. Check your wallet&apos;s activity before you send anything again.</Note>}
      {!unsent && <p className="bk-under">You can leave this page. Come back to see it arrive.</p>}
      {links}
      {mayGiveUp && (giving
        ? <>
            <p className="bk-under">Only do this if your wallet shows no such transaction, or shows it as cancelled. Otherwise keep waiting.</p>
            <button type="button" className="btn line wide" onClick={close}>Yes, stop looking</button>
          </>
        : <button type="button" className="btn line wide" onClick={() => setGiving(true)}>Stop looking</button>)}
      {view.canFinish && view.message && view.attestation && (
        <>
          <Stopped title="It is taking too long">You can finish it yourself. This needs a little test ETH on {target.name}.</Stopped>
          {owner && (
            <Gate wallet={wallet} network={target.name} why={`Finishing happens on ${target.name}, a test network.`}>
              {wallet.eth !== undefined && wallet.eth < MIN_ETH
                ? <Stopped title={`You need a little test ETH on ${target.name}`} action={<button type="button" className="btn line" onClick={() => void wallet.refresh()}>Check again</button>}>Get some from the faucets on this page.</Stopped>
                : <button type="button" className="btn go wide" disabled={!!finish.busy} aria-busy={!!finish.busy}
                    onClick={() => void finish.run(receiveCall(to, view.message!, view.attestation!), {
                      onSent: (finishHash) => { const current = getTransfer(t.id); if (current) saveTransfer({ ...current, finishHash }); },
                    })}>
                    {finish.busy ? <>{finish.busy === "wallet" ? "Confirm in your wallet" : "Finishing"} <span className="spin" aria-hidden /></> : <>Finish it yourself <Icon name="go" /></>}
                  </button>}
            </Gate>
          )}
          {finish.outcome?.kind === "refused" && finish.outcome.reason?.includes("Nonce already used")
            ? <Note>It may have arrived already. Checking.</Note>
            : <ActionNote outcome={finish.outcome} txUrl={target.txUrl} network={target.name} />}
        </>
      )}
    </div>
  );
}
