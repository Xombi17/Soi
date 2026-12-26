"use client";
import { useEffect, useEffectEvent, useState } from "react";
import type { Hex } from "@ethcm/api";
import type { PublicClient } from "viem";
import { useConfig } from "wagmi";
import { getPublicClient } from "wagmi/actions";
import { BRIDGE_ABI } from "./calls.ts";
import { fetchStatus } from "./circle.ts";
import { findSend } from "./recover.ts";
import { MESSAGE_TRANSMITTER, SIDES, otherSide } from "./routes.ts";
import { getTransfer, getTransfers, saveTransfer, type Transfer } from "./store.ts";
import { pollDelay, progress, type Progress, type Seen } from "./track.ts";

/** How long a sent transaction may go unmined before the chain is searched for a sped-up one. */
const REPLACED_MS = 60_000;

const receipt = (client: PublicClient, hash: Hex) =>
  client.getTransactionReceipt({ hash }).then((r) => r.status, () => undefined);

export type Tracked = Progress & {
  mintHash?: Hex;
  /** For finishing it by hand. */
  message?: Hex;
  attestation?: Hex;
  /** The last check did not get through. */
  offline: boolean;
};

/** Follows one saved transfer until it arrives or fails, and saves what it learns. */
export function useTrack(t: Transfer, onArrived: () => void): Tracked {
  const config = useConfig();
  const arrived = useEffectEvent(onArrived);
  const [view, setView] = useState<Tracked>(() => ({ ...progress(t, {}, t.createdAt), offline: false, mintHash: t.mintHash }));

  useEffect(() => {
    let on = true;
    let timer: ReturnType<typeof setTimeout>;
    let seen: Seen = {};
    let cursor: bigint | undefined;
    const source = getPublicClient(config, { chainId: SIDES[t.from].chainId }) as PublicClient;
    const destination = getPublicClient(config, { chainId: SIDES[otherSide(t.from)].chainId }) as PublicClient;

    /** Never brings back a transfer that was removed meanwhile. */
    const keep = (change: Partial<Transfer>) => {
      const now = getTransfer(t.id);
      if (now) saveTransfer({ ...now, ...change });
    };
    const search = async (current: Transfer) => {
      const taken = new Set(getTransfers().filter((x) => x.id !== t.id && x.hash).map((x) => x.hash!.toLowerCase()));
      const found = await findSend(source, current, taken, cursor);
      cursor = found.next;
      if (found.hash && found.hash !== current.hash) keep({ hash: found.hash });
    };

    const read = async (current: Transfer) => {
      if (!current.hash) return search(current);
      const answer = await fetchStatus(current, current.hash);
      // A node of Circle's that is behind must not undo what another one said.
      if (!seen.circle || answer?.complete || (answer && !seen.circle.complete)) seen.circle = answer;
      if (!seen.circle) {
        seen.sent = await receipt(source, current.hash);
        if (!seen.sent && Date.now() - current.createdAt > REPLACED_MS) await search(current);
      }
      const { mintHash } = seen.circle ?? {};
      if (mintHash) seen.mint = await receipt(destination, mintHash);
      if (current.finishHash) seen.finish = await receipt(destination, current.finishHash);
      const nonce = seen.circle?.nonce;
      if (nonce && progress(current, seen, Date.now()).canFinish)
        seen.used = (await destination.readContract({ address: MESSAGE_TRANSMITTER, abi: BRIDGE_ABI, functionName: "usedNonces", args: [nonce] })) !== 0n;
    };

    const tick = async () => {
      const before = getTransfer(t.id);
      if (!before || before.state || before.closed) return;
      let offline = false;
      try {
        await read(before);
      } catch {
        offline = true;
      }
      const current = getTransfer(t.id);
      if (!on || !current) return;
      const next = progress(current, seen, Date.now());
      const mintHash = seen.finish === "success" ? current.finishHash : seen.mint === "success" ? seen.circle?.mintHash : current.mintHash;
      setView({ ...next, offline, mintHash, message: seen.circle?.message, attestation: seen.circle?.attestation });
      if ((next.step === "arrived" || next.step === "failed") && !current.state) {
        keep({ state: next.step, mintHash });
        arrived();
      }
      const delay = pollDelay(next.step, Date.now() - current.createdAt);
      if (delay !== undefined) timer = setTimeout(tick, delay);
    };

    void tick();
    return () => { on = false; clearTimeout(timer); };
    // A new hash starts over; the rest is read from the store each round.
  }, [config, t.id, t.from, t.hash, t.finishHash]);

  if (t.state) return { ...view, step: t.state, canFinish: false, slow: false, mintHash: t.mintHash ?? view.mintHash };
  return view.step === "looking" && t.hash ? { ...view, step: "sent" } : view;
}
