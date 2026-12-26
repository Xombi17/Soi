import { useRef } from "react";
import { Icon, Note, Rows } from "@/components/soi";
import { MIN_SIDE } from "@/lib/verify";
import { passes, type Picked } from "./pictures";

const OUTLINE = {
  passport: "M20 8h56v80H20zM48 30a14 14 0 100 28 14 14 0 000-28zM34 44h28M48 30c-8 8-8 20 0 28 8-8 8-20 0-28M34 70h28M38 78h20",
  stay: "M20 8h56v80H20zM30 30h36v30H30zM36 40h24M36 50h16M34 72h28",
};

export const Frame = ({ kind, picked, busy }: { kind: keyof typeof OUTLINE; picked?: Picked; busy: boolean }) => (
  <div className="vf-doc" data-read={(picked && !busy) || undefined}>
    {/* The person's own file, straight from memory: the image optimiser must never see it. */}
    {picked?.opens ? <img src={picked.url} alt={kind === "passport" ? "Your passport photo" : "Your stamp or visa photo"} />
      : <svg viewBox="0 0 96 96" aria-hidden><path d={OUTLINE[kind]} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>}
    <i className="finder-corners" aria-hidden />
    {busy && <span className="vf-line" aria-hidden />}
  </div>
);

/** A file button. `capture` asks a phone for its camera; without it the person picks from their files. */
export function Pick({ label, capture, main, onFile }: { label: string; capture?: "environment" | "user"; main?: boolean; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={main ? "btn go wide" : "btn line wide"} onClick={() => input.current?.click()}>{label}</button>
      <input ref={input} type="file" accept="image/*" capture={capture} hidden onChange={(e) => {
        const file = e.target.files?.[0];
        // Cleared so the page holds no File, and the same picture can be chosen again.
        e.target.value = "";
        if (file) onFile(file);
      }} />
    </>
  );
}

const NOT = "Not checked";
export function Results({ picked }: { picked: Picked }) {
  const { opens, large, sharp, width, height } = picked;
  const row = (label: string, ok: boolean, text: string) => [ok ? "check" : "alert", label, <span key="v" className={ok ? undefined : "vf-ember"}>{text}</span>] as const;
  const problem = !opens ? "This file does not open as a picture. A HEIC photo may need saving as JPEG first."
    : !large ? `This picture is too small. Its short side needs ${MIN_SIDE} pixels.`
    : !sharp ? "This picture looks blurred. Hold still and try again in good light." : null;
  return (
    <>
      <Rows rows={[
        [...row("Opens as a picture", opens, opens ? "Yes" : "No")],
        [...row("Large enough", large, opens ? `${large ? "Yes" : "No"}, ${width} × ${height}` : NOT)],
        [...row("Sharp enough", sharp, opens ? (sharp ? "Yes" : "No") : NOT)],
      ]} />
      {problem && <Note icon="alert" loud>{problem}</Note>}
      {passes(picked) && <p className="vf-quiet">We only check size and focus. Nothing on it is read.</p>}
    </>
  );
}
