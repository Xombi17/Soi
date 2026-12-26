"use client";
import { memo } from "react";
import type { BookOutcome, FlowId, PayOutcome, Story } from "@/lib/flow/types";
import { explorerUrl } from "@/lib/flow/story";

export type Stub = { key: string; text: string };
export type Actions = { jump(at: number): void; back(): void; next(): void; toggle(): void; outcome(value: PayOutcome | BookOutcome): void; pick(key: string): void; simulate(): void };

const QUESTIONS: Record<FlowId, { ask: string; answers: [PayOutcome | BookOutcome, string][] }> = {
  pay: { ask: "What happens to the payout?", answers: [["works", "It arrives"], ["fails", "It fails"]] },
  book: { ask: "How does it end?", answers: [["happens", "It happens"], ["seller", "Jurors: host"], ["payer", "Jurors: traveller"], ["split", "Jurors: split"]] },
};

/** The steps of an ordinary story, shown unpunched until there is one. */
const USUAL: Record<FlowId, string[]> = { pay: ["Price", "Paid", "Payout", "Settled"], book: ["Offered", "Accepted", "Complaint", "Jury vote", "Decision"] };

const ICONS = { back: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7", play: "M8 5l11 7-11 7z", pause: "M8 5v14M16 5v14", again: "M6 9a7 7 0 1 1-1 5M5 4v6h6" };
const Glyph = ({ name }: { name: keyof typeof ICONS }) => <svg viewBox="0 0 24 24" aria-hidden><path d={ICONS[name]} /></svg>;

type Props = {
  flow: FlowId; sim: boolean; story?: Story; at: number; say: string; offer: boolean; priced?: boolean;
  playing: boolean; ended: boolean; still: boolean; outcome: PayOutcome | BookOutcome; stubs: Stub[]; current?: string; actions: Actions; wait?: string;
};

export const StoryRow = memo(function StoryRow({ flow, sim, story, at, say, offer, priced, playing, ended, still, outcome, stubs, current, actions, wait }: Props) {
  const step = story?.steps[at];
  const call = step?.call;
  const again = sim && ended && !still;
  return (
    <div className="lv-row">
      <div className="lv-words-side">
        <div className="lv-say" aria-live="polite"><p key={say}>{say}</p></div>
        <div className="lv-under">
          <div className="lv-keys">
            <button type="button" aria-label="Back" disabled={!story || at === 0} onClick={actions.back}><Glyph name="back" /></button>
            {!still && (
              <button type="button" className={again ? "lv-again" : undefined} aria-label={again ? undefined : playing ? "Pause" : "Play"} disabled={!story} onClick={actions.toggle}>
                <Glyph name={again ? "again" : playing ? "pause" : "play"} />{again && "Play again"}
              </button>
            )}
            <button type="button" aria-label="Next" disabled={!story || at >= story.steps.length - 1} onClick={actions.next}><Glyph name="next" /></button>
          </div>
          <div className="lv-call">
            {wait ? <span className="lv-mono">{wait}</span> : call && <span className="lv-mono">{call.name}, {call.via === "court" ? "from" : "sent by"} {call.by}</span>}
            {step?.id === "quote" && priced !== undefined && <span>{priced ? "Real price from our API" : "Sample price"}</span>}
            {step?.tx && <a href={explorerUrl(flow, step.tx)} target="_blank" rel="noreferrer">See the transaction</a>}
            {offer && <button type="button" onClick={actions.simulate}>Switch to Simulation</button>}
          </div>
        </div>
      </div>

      <div className="lv-play">
        {sim ? (
          <div className="lv-choose" role="group" aria-label={QUESTIONS[flow].ask}>
            <b>{QUESTIONS[flow].ask}</b>
            <div className="lv-tabs">{QUESTIONS[flow].answers.map(([value, name]) => <button key={value} type="button" aria-pressed={outcome === value} onClick={() => actions.outcome(value)}>{name}</button>)}</div>
          </div>
        ) : (
          <div className="lv-stubs" role="group" aria-label="Real records, newest first">
            {stubs.map((s) => <button key={s.key} type="button" aria-pressed={current === s.key} onClick={() => actions.pick(s.key)}>{s.text}</button>)}
          </div>
        )}
        <ol className="lv-steps" data-flow={flow} data-count={story?.steps.length ?? USUAL[flow].length}>
          {!story && USUAL[flow].map((name) => <li key={name}><button type="button" disabled><i aria-hidden />{name}</button></li>)}
          {story?.steps.map((s, i) => (
            <li key={`${i}-${s.id}`}>
              <button type="button" aria-current={i === at ? "step" : undefined} data-punched={i <= at || undefined} onClick={() => actions.jump(i)}>
                <i aria-hidden />{s.title}
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
});
