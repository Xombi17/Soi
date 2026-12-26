"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Hex } from "@ethcm/api";
import { useConfig } from "wagmi";
import { getConnection, getPublicClient, writeContract } from "wagmi/actions";
import { oneAtATime, runSteps, type Outcome } from "./action.ts";
import type { Call } from "./calls.ts";

const RECEIPT_WAIT_MS = 120_000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export type Busy = "checking" | "wallet" | "mining";

export type RunOptions = {
  allowanceWaitMs?: number;
  /** Just before the wallet is asked. */
  onWallet?: () => void;
  /** As soon as the wallet returns a hash. */
  onSent?: (hash: Hex) => void;
};

export function useAction() {
  const config = useConfig();
  const [busy, setBusy] = useState<Busy>();
  const [hash, setHash] = useState<Hex>();
  const [outcome, setOutcome] = useState<Outcome>();
  const [gate] = useState(oneAtATime);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  /** Resolves to undefined when ignored because one is already running. */
  const run = useCallback((call: Call, options?: RunOptions) => gate(async () => {
    setBusy("checking");
    setHash(undefined);
    setOutcome(undefined);
    const { chainId, ...request } = call;
    const { address: account, chainId: walletChain } = getConnection(config);
    const client = getPublicClient(config, { chainId });
    const result: Outcome | undefined = !account || !client ? { kind: "refused", reason: "no wallet connected" }
      : walletChain !== chainId ? { kind: "refused", reason: "wrong network" }
      : await runSteps({
          simulate: () => client.simulateContract({ ...request, account }),
          write: () => writeContract(config, { ...request, chainId, account }),
          wait: async (sent) => {
            let replaced: "cancelled" | "replaced" | "repriced" | undefined;
            const r = await client.waitForTransactionReceipt({ hash: sent, timeout: RECEIPT_WAIT_MS, onReplaced: (x) => { replaced = x.reason; } });
            return { status: r.status, hash: r.transactionHash, replaced };
          },
          onStage: (stage, sent) => {
            if (stage === "wallet") options?.onWallet?.();
            else if (sent) options?.onSent?.(sent);
            setBusy(stage);
            setHash(sent);
          },
          wanted: () => mounted.current,
          allowanceWaitMs: options?.allowanceWaitMs,
          sleep, now: Date.now,
        });
    setOutcome(result);
    setBusy(undefined);
    return result;
  }), [config, gate]);

  const reset = useCallback(() => { setOutcome(undefined); setHash(undefined); }, []);

  return { run, busy, hash, outcome, reset };
}
