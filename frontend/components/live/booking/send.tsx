"use client";
import { useEffect, useState, type ReactNode } from "react";
import type { Call } from "@/lib/live/booking/calls";
import { useAction } from "@/lib/live/booking/use-action";
import { ConnectButton, type useWallet } from "../connect";
import { ActionNote } from "./parts";

const CATCH_UP_MS = 60_000;

/** One button's transaction. After `done` it stays busy until `marker`, read from the chain, changes. */
export function useSend(marker: string, refresh: () => Promise<unknown>) {
  const action = useAction();
  const [from, setFrom] = useState<string>();
  const [gaveUp, setGaveUp] = useState(false);
  const behind = action.outcome?.kind === "done" && from === marker;
  const waiting = behind && !gaveUp;
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => setGaveUp(true), CATCH_UP_MS);
    return () => clearTimeout(t);
  }, [waiting]);

  /** `settles: false` for a transaction that does not change `marker`. */
  const run = async (call: Call, { settles = true, allowanceWaitMs }: { settles?: boolean; allowanceWaitMs?: number } = {}) => {
    setFrom(settles ? marker : undefined);
    setGaveUp(false);
    const outcome = await action.run(call, { allowanceWaitMs });
    if (outcome && outcome.kind !== "declined") void refresh();
    return outcome;
  };
  return { run, outcome: action.outcome, busy: action.busy ?? (waiting ? ("mining" as const) : undefined), late: behind && gaveUp };
}

export function SendButton({ send, onClick, children, className = "btn go wide" }: {
  send: ReturnType<typeof useSend>; onClick: () => void; children: ReactNode; className?: string;
}) {
  const { busy } = send;
  return (
    <>
      <button type="button" className={className} disabled={!!busy} aria-busy={!!busy} onClick={onClick}>
        {busy ? <>{busy === "checking" ? "Checking" : busy === "wallet" ? "Confirm in your wallet" : "Waiting for the network"} <span className="spin" aria-hidden /></> : children}
      </button>
      {busy === "wallet" && <p className="bk-under" role="status">If your wallet app does not open, open it yourself.</p>}
      {send.late && <p className="bk-under" role="status">It went through, but this page has not caught up. Look again in a minute.</p>}
      <ActionNote outcome={send.outcome} />
    </>
  );
}

/** A button that sends needs a wallet on Arbitrum Sepolia first. */
export function Gate({ wallet, children, network = "Arbitrum Sepolia", why = `Bookings use ${network}, a test network.` }: {
  wallet: ReturnType<typeof useWallet>; children: ReactNode; network?: string; why?: string;
}) {
  const [stayed, setStayed] = useState(false);
  if (!wallet.ready) return <button type="button" className="btn go wide" disabled aria-busy>Checking your wallet <span className="spin" aria-hidden /></button>;
  if (!wallet.address) return <ConnectButton />;
  if (!wallet.rightChain) return (
    <>
      <button type="button" className="btn go wide" onClick={async () => { setStayed(false); setStayed(!(await wallet.switchChain())); }}>Switch network</button>
      <p className="bk-under" role="status">{stayed ? `The network did not change. Switch to ${network} in your wallet.` : why}</p>
    </>
  );
  return children;
}
