"use client";
import { memo } from "react";
import { txUrl } from "@/lib/live/chain";
import type { Step } from "@/lib/flow/types";

export type Actions = { jump(at: number): void; back(): void; next(): void; toggle(): void; again(): void; choose(choice: string): void; record(by: number): void };

export const CHOICES: [string, string][] = [["works", "Payout completes"], ["fails", "Payout fails"], ["live", "Testnet payments"]];

type Props = {
  step?: Step; at: number; count: number; say: string; next?: string; playing: boolean; ended: boolean; still: boolean;
  /** The line about the real record on screen, in live only. */
  record?: string; many: boolean; note?: string; offer: boolean; actions: Actions;
};

/** Where the story stands, in words, and the one button that moves it on. */
export const Controls = memo(function Controls({ step, at, count, say, next, playing, ended, still, record, many, note, offer, actions }: Props) {
  const last = count > 0 && at === count - 1;
  return (
    <div className="lv-foot">
      {/* One row in both modes, so the chart is the same size in both. */}
      <div className="lv-meta">
        {record && (
          <>
            <b>{record}</b>
            <button type="button" disabled={!many} onClick={() => actions.record(-1)}>Previous</button>
            <button type="button" disabled={!many} onClick={() => actions.record(1)}>Next payment</button>
            {step?.tx && <a href={txUrl(step.tx)} target="_blank" rel="noreferrer">See the transaction</a>}
          </>
        )}
        <p className="lv-count">{count ? `Step ${at + 1} of ${count}` : " "}{note && <span>{note}</span>}</p>
      </div>
      <div className="lv-line">
        <div className="lv-say" aria-live="polite"><p key={say}>{say}</p></div>
        <div className="lv-keys">
          {offer && <button type="button" onClick={() => actions.choose(CHOICES[0][0])}>Play an example</button>}
          <button type="button" disabled={at === 0 || !count} onClick={actions.back}>Back</button>
          {!still && !(ended && last) && <button type="button" disabled={!count} onClick={actions.toggle}>{playing ? "Pause" : "Play"}</button>}
          <button type="button" className="lv-next" disabled={!count || (!next && !ended && !last)} onClick={next ? actions.next : actions.again}>
            {next ?? "Watch again"}
          </button>
        </div>
      </div>
    </div>
  );
});
