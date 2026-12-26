"use client";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { Hex } from "@ethcm/api";
import { usePublicClient } from "wagmi";
import { Icon, Note, Stopped } from "@/components/soi";
import { readEvidenceText } from "@/lib/live/booking/api";
import { evidenceCall } from "@/lib/live/booking/calls";
import { BOOKING_CHAIN_ID, evidenceSent, readEvidenceUri } from "@/lib/live/booking/chain";
import { useWallet } from "../connect";
import { Gate, SendButton, useSend } from "./send";

/** Whether the payer's words are on chain. `sent` is undefined when that is not known. */
export function useEvidence(disputeId: bigint, payer: Hex) {
  const client = usePublicClient({ chainId: BOOKING_CHAIN_ID });
  const query = useQuery({
    queryKey: ["booking-evidence", String(disputeId), payer],
    queryFn: () => evidenceSent(client!, disputeId, payer),
    enabled: !!client,
    refetchInterval: (q) => (q.state.data ? false : 10_000),
    networkMode: "always",
    retry: 1,
  });
  // A failed read after "not sent" is unknown too: it may have been sent since.
  const failed = query.isError && !query.data;
  return { sent: failed ? undefined : query.data, failed, check: query.refetch };
}

export function Evidence({ id, disputeId, evidence }: { id: Hex; disputeId: bigint; evidence: ReturnType<typeof useEvidence> }) {
  const wallet = useWallet("booking");
  const client = usePublicClient({ chainId: BOOKING_CHAIN_ID });
  const send = useSend(String(evidence.sent), evidence.check);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState(false);
  const working = useRef(false);

  const submit = async () => {
    if (!client || working.current) return;
    working.current = true;
    setProblem(false);
    setReading(true);
    try {
      let text: string;
      try {
        text = await readEvidenceText(id, await readEvidenceUri(client, id));
      } catch {
        setProblem(true);
        return;
      } finally {
        setReading(false);
      }
      await send.run(evidenceCall(disputeId, text));
    } finally {
      working.current = false;
    }
  };

  if (evidence.sent) return <Note icon="check">Evidence sent. The jurors can read it.</Note>;
  if (evidence.failed) return (
    <>
      <p className="note" data-loud role="alert"><Icon name="alert" /><span>Could not check whether your words reached the jurors.</span></p>
      <button type="button" className="btn ink wide" onClick={() => evidence.check()}>Check again</button>
    </>
  );
  if (evidence.sent === undefined) return <p className="bk-under" role="status">Checking whether your words reached the jurors</p>;
  return (
    <>
      <Stopped title="One more step: send your words to the jurors">Do it now. The jurors&apos; reading period is 15 minutes.</Stopped>
      <Gate wallet={wallet}>
        {reading ? <button type="button" className="btn go wide" disabled aria-busy>Reading your words <span className="spin" aria-hidden /></button>
          : <SendButton send={send} onClick={submit}>Send evidence</SendButton>}
        {problem && <p className="note" data-loud role="alert"><Icon name="alert" /><span>Could not read your words from the server. Nothing was sent. Try again.</span></p>}
      </Gate>
    </>
  );
}
