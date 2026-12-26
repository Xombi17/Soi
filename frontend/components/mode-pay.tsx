"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from "react";
import cup from "@/art/cup.webp";
import { useScene } from "@/components/bits-use";
import { ModeMorph } from "@/components/mode-morph";
import { Art, Dot, Icon } from "@/components/soi";
import { baht, satangToUsdcMicro, usdc } from "@/lib/money";

type Radios = { legend: string; names: string[]; at: number; onPick(i: number): void };

/** onClick as well as onChange: picking what is already chosen must also count as the person taking over. */
function Choices({ legend, names, at, onPick, className, punched }: Radios & { className: string; punched?(i: number): boolean }) {
  const group = useId();
  return (
    <fieldset className={className}>
      <legend className="sr">{legend}</legend>
      {names.map((name, i) => (
        <label key={name} data-punched={punched?.(i) || undefined}>
          <input type="radio" name={group} checked={at === i} onChange={() => onPick(i)} onClick={() => onPick(i)} />
          {punched && <b className="punch" aria-hidden><i /><u /></b>}
          <span>{name}</span>
        </label>
      ))}
    </fieldset>
  );
}

export const Picker = (props: Radios) => <Choices {...props} className="pass-picker" />;
export const Steps = ({ punched, ...rest }: Radios & { punched(i: number): boolean }) => <Choices {...rest} punched={punched} className="pass-steps" />;

/** Keyed by its value, so only a character that changes rolls in. */
export const Roll = ({ value }: { value: string }) => (
  <>
    <span className="roll" aria-hidden>{[...value].map((d, i) => <span key={`${i}${d}`}>{d}</span>)}</span>
    <span className="sr">{value}</span>
  </>
);

type PassProps = { id: string; className: string; serial: string; href: string; action: string; step: number; live?: boolean; seen?: boolean; ref?: Ref<HTMLElement>; children: ReactNode };

/** A die-cut ticket. Its call to action is the stub that tears off. */
export const Pass = ({ className, serial, href, action, step, live, seen, children, ...rest }: PassProps) => (
  <article {...rest} className={`pass ${className}`} data-step={step} data-live={live || undefined} data-seen={seen || undefined}>
    <div className="pass-main">
      <p className="pass-top"><span className="mono">{serial}</span><i className="pass-hole" aria-hidden /><i className="pass-mark" aria-hidden>{"//"}</i></p>
      {children}
      <i className="pass-perf" aria-hidden />
    </div>
    <Link className="pass-stub" href={href}><span>{action}</span><Icon name="go" /></Link>
  </article>
);

const COFFEE_SATANG = 6000n;
const CUPS = ["One coffee", "Two coffees"];
const STEPS = ["Scan", "Check", "Pay"];
const SAYS = [
  "Point your camera at the shop's PromptPay QR.",
  "See the price in baht and in USDC. It is held for two minutes.",
  "Confirm in your wallet and you are done. Shop payouts are simulated for now.",
];
const CUP_SIZES = "(min-width: 56rem) 16vw, 32vw";

export function ModePay() {
  const [cups, setCups] = useState(0);
  const [step, setStep] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const taken = useRef(false);
  const stop = () => { taken.current = true; timers.current.forEach(clearTimeout); };
  const [ref, live] = useScene(600, () => {
    if (taken.current) return;
    timers.current = [1, 2].map((s) => setTimeout(() => setStep(s), s * 1700));
  });
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const satang = COFFEE_SATANG * BigInt(cups + 1);
  const price = baht(satang, true);

  return (
    <Pass ref={ref} id="quick-pay" className="pass-pay" serial="DEMO-0001" href="/scan" action="Scan to pay" step={step} live={live}>
      <div className="pass-body">
        <h3>Pay like a local<Dot /></h3>
        <div className="coaster" data-two={cups === 1 || undefined} aria-hidden>
          <Art className="cup-more" src={cup} sizes={CUP_SIZES} />
          <Art className="cup" src={cup} sizes={CUP_SIZES} />
        </div>
        <ModeMorph step={step} price={`฿${price}`} />
      </div>

      <div className="pass-line">
        <Picker legend="How many coffees" names={CUPS} at={cups} onPick={(i) => { stop(); setCups(i); }} />
        <p>฿<Roll value={price} /> = <Roll value={usdc(satangToUsdcMicro(satang))} /> USDC, sample price</p>
      </div>

      <Steps legend="Steps to pay" names={STEPS} at={step} punched={(i) => i <= step} onPick={(i) => { stop(); setStep(i); }} />
      <p className="pass-say" aria-live="polite">{SAYS[step]}</p>
    </Pass>
  );
}
