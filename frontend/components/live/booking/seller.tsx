"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { Hex } from "@ethcm/api";
import { Icon, Note } from "@/components/soi";
import { askSellerAgent, readSellerAnswer } from "@/lib/live/booking/api";
import { askSeller, readAnswer, type SellerAnswer, type SellerCheck } from "@/lib/live/booking/seller";
import { when, type Loaded } from "./parts";

const RULES = "The seller's agent follows fixed rules.";

/** Undefined when there is nothing to show: not asked, or no agent. */
export type Asked = "checking" | SellerAnswer | undefined;

/** Asks once for this page view, as soon as `due`. */
export function useSellerAgent(id: Hex, due: boolean, refresh: Loaded["refresh"]): Asked {
  const [state, setState] = useState<Asked>();
  const asked = useRef(false);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => { gone.current = true; };
  }, []);
  useEffect(() => {
    if (!due || asked.current) return;
    asked.current = true;
    setState("checking");
    const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
    void askSeller(() => askSellerAgent(id), { now: Date.now, sleep, gone: () => gone.current }).then((answer) => {
      if (gone.current) return;
      setState(answer);
      // The chain says whether it was accepted, so read it again.
      if (answer?.decision === "accepted") void refresh();
    });
  }, [due, id, refresh]);
  return state;
}

const Checks = ({ checks }: { checks: SellerCheck[] }) => (
  <ul>
    {checks.map((c, i) => (
      <li key={i} style={{ display: "flex", gap: "var(--s2)", padding: "0.5rem 0", borderTop: "1px solid var(--line)", overflowWrap: "anywhere" }}>
        <Icon name={c.ok ? "check" : "alert"} />
        <p><b>{c.name.charAt(0).toUpperCase() + c.name.slice(1)}</b><span className="sr">, {c.ok ? "passed" : "failed"}</span><br />{c.note}</p>
      </li>
    ))}
  </ul>
);

/** While the booking is still only offered. */
export function SellerAgent({ asked, deadline }: { asked: Asked; deadline: bigint }) {
  if (!asked) return null;
  if (asked === "checking" || asked.decision === "waiting") return (
    <p className="note" role="status"><span className="spin" aria-hidden /><span>The seller&apos;s agent is checking your booking. {RULES}</span></p>
  );
  return (
    <div role="status">
      {asked.decision === "refused"
        ? <Note icon="alert">The seller&apos;s agent did not take this booking. You can take your money back after {when(deadline)}. {RULES}</Note>
        : <Note icon="clock">The seller&apos;s agent sent its answer. Waiting for the network to show it. {RULES}</Note>}
      <Checks checks={asked.checks} />
    </div>
  );
}

/** What the agent checked, on a booking the chain shows as accepted. */
export function SellerChecks({ id }: { id: Hex }) {
  const { data } = useQuery({
    queryKey: ["booking-seller", id],
    queryFn: async ({ signal }) => readAnswer(await readSellerAnswer(id, signal)) ?? null,
    retry: false,
  });
  if (data?.decision !== "accepted" || data.checks.length === 0) return null;
  return (
    <div>
      <h2>What the seller&apos;s agent checked</h2>
      <p className="bk-under">{RULES}</p>
      <Checks checks={data.checks} />
    </div>
  );
}
