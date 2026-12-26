"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import cup from "@/art/cup.webp";
import { useScene } from "@/components/bits-use";
import { Art, Dot, Icon } from "@/components/soi";
import { baht, satangToUsdcMicro, usdc } from "@/lib/money";

type Radios = { legend: string; at: number; onPick(i: number): void };
type Option = { name: string; shown: ReactNode };

/** onClick as well as onChange: picking what is already chosen must also count as the person taking over. */
function Choices({ legend, at, onPick, options, className, style }: Radios & { options: Option[]; className: string; style?: CSSProperties }) {
  const group = useId();
  return (
    <fieldset className={className} style={style}>
      <legend className="sr">{legend}</legend>
      {options.map((o, i) => (
        <label key={o.name}>
          <input type="radio" name={group} aria-label={o.name} checked={at === i} onChange={() => onPick(i)} onClick={() => onPick(i)} />
          <span aria-hidden>{o.shown}</span>
        </label>
      ))}
    </fieldset>
  );
}

export const Picker = (props: Radios & { options: Option[] }) => <Choices {...props} className="mode-picker" />;
export const Segments = ({ options, ...rest }: Radios & { options: string[] }) => (
  <Choices {...rest} options={options.map((o) => ({ name: o, shown: o }))} className="mode-segments" style={{ "--n": options.length, "--at": rest.at } as CSSProperties} />
);

const COFFEE_SATANG = 6000n;
const CUPS = ["One coffee", "Two coffees"].map((name, i) => ({ name, shown: <><Icon name="cup" />{i + 1}</> }));
const STEPS = ["Scan", "Check", "Pay"];
const SAYS = [
  "Point your camera at the shop's PromptPay QR.",
  "See the price in baht and in USDC. It is held for two minutes.",
  "Confirm in your wallet and you are done. Shop payouts are simulated for now.",
];

/** A made-up code, so no bank name or logo can ever appear. */
const Glyph = () => (
  <g fill="currentColor">
    {[[0, 0], [34, 0], [0, 34]].map(([x, y]) => (
      <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}><rect x="1.25" y="1.25" width="11.5" height="11.5" rx="2" fill="none" stroke="currentColor" strokeWidth="2.5" /><rect x="4" y="4" width="6" height="6" rx="1" /></g>
    ))}
    <path d="M20 2h4v4h-4zM26 6h4v4h-4zM20 10h4v4h-4zM2 20h4v4H2zM10 20h8v4h-8zM32 20h4v4h-4zM40 20h8v4h-8zM6 26h4v4H6zM16 28h6v4h-6zM28 26h4v8h-4zM36 28h6v4h-6zM44 28h4v4h-4zM20 36h4v4h-4zM26 40h8v4h-8zM36 36h12v4H36zM20 44h4v4h-4zM38 44h4v4h-4zM44 44h4v4h-4z" />
  </g>
);

export function ModePay() {
  const [cups, setCups] = useState(0);
  const [step, setStep] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const taken = useRef(false);
  const stop = () => { taken.current = true; timers.current.forEach(clearTimeout); };
  const [ref, live] = useScene(600, () => {
    if (taken.current) return;
    timers.current = [1, 2].map((s) => setTimeout(() => setStep(s), s * 1500));
  });
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const satang = COFFEE_SATANG * BigInt(cups + 1);
  const dollars = usdc(satangToUsdcMicro(satang));
  const on = (s: number) => step === s || undefined;

  return (
    <article ref={ref} className="mode-card mode-pay" id="quick-pay" data-live={live || undefined}>
      <div className="mode-top">
        <p className="mode-chip">Quick Pay</p>
        <Picker legend="How many coffees" at={cups} onPick={(i) => { stop(); setCups(i); }} options={CUPS} />
      </div>
      <h3>Pay like a local<Dot /></h3>

      <div className="mode-scene mode-counter" data-step={step} data-two={cups === 1 || undefined} aria-hidden>
        <div className="mode-cups">
          <Art className="mode-cup-more" src={cup} sizes="(min-width: 56rem) 9rem, 24vw" />
          <Art className="mode-cup" src={cup} sizes="(min-width: 56rem) 9rem, 24vw" />
        </div>
        <svg className="mode-stand" viewBox="-2 -2 84 104">
          <rect className="mode-edge mode-board" x="6" y="2" width="68" height="90" rx="8" />
          <path className="mode-edge mode-head" d="M6 20V10a8 8 0 018-8h52a8 8 0 018 8v10z" />
          <g transform="translate(16 32)"><Glyph /><rect x="22" y="18" width="6" height="6" rx="1" fill="var(--persimmon)" /></g>
          <rect className="mode-edge mode-base" x="0" y="86" width="80" height="14" rx="5" />
        </svg>
        <svg className="mode-link" viewBox="0 0 40 12" preserveAspectRatio="none"><path d="M3 6h34" /></svg>
        <div className="mode-phone">
          <i className="mode-notch" />
          <div className="mode-screens">
            <div className="mode-screen" data-on={on(0)}>
              <span className="mode-aim"><svg viewBox="0 0 48 48"><Glyph /></svg><i className="finder-corners" /></span>
              <i className="mode-sweep" />
            </div>
            <div className="mode-screen" data-on={on(1)}>
              <b>฿{baht(satang)}</b><span>{dollars} USDC</span><em>Confirm</em>
            </div>
            <div className="mode-screen" data-on={on(2)}>
              <i className="mode-done"><Icon name="check" /></i><b>Confirmed</b><em>Simulated</em>
            </div>
          </div>
        </div>
        <i className="mode-bar" />
      </div>

      <Segments legend="Steps to pay" options={STEPS} at={step} onPick={(i) => { stop(); setStep(i); }} />
      <p className="mode-say" aria-live="polite">{SAYS[step]}</p>

      <div className="mode-foot">
        <p><small>{CUPS[cups].name}, sample price</small><b>฿{baht(satang, true)} = {dollars} USDC</b></p>
        <Link className="btn ink" href="/scan">Scan to pay <Icon name="go" /></Link>
      </div>
    </article>
  );
}
