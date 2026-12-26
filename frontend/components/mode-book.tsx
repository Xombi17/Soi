"use client";
import { useState } from "react";
import cooking from "@/art/class.webp";
import lock from "@/art/lock.webp";
import passes from "@/art/passes.webp";
import scales from "@/art/scales.webp";
import scooter from "@/art/scooter.webp";
import { useScene } from "@/components/bits-use";
import { Pass, Picker, Roll, Steps } from "@/components/mode-pay";
import { Art, Dot } from "@/components/soi";
import { ITEMS } from "@/lib/bookings";
import { usdc } from "@/lib/money";

const IDS = ["scooter", "cooking", "tour"] as const;
const PICTURES = { scooter, cooking, tour: passes };
const NAMES = ["Scooter", "Cooking class", "Tour"];
const STEPS = ["You book", "It happens", "It doesn't"];
const HOLDER = ["Held", "Released", "Jurors"];
const SAYS = [
  "A contract holds your money, so the host cannot take it yet.",
  "You release the payment, and the host gets paid.",
  "Report it within 24 hours and independent jurors decide who gets the money. There is a court fee.",
];

/** Printed line art: ridge, tree, temple and chedi on one ground line. */
const Skyline = () => (
  <svg className="skyline" viewBox="0 0 800 260" preserveAspectRatio="xMidYMax meet" aria-hidden>
    <g className="line">
      <path d="M0 150L70 112l34 16 76-62 40 34 30-14 82 64M250 138l86-90 34 30 24-12 70 66 40-20 62 34M520 148l54-36 36 18M720 152l40-26 40 20" />
      <path d="M180 66l-6 34 18-8M336 48l-2 36 20-6" />
      <path d="M92 258v-70M92 214l-30-26M92 202l32-30" />
      <path d="M262 258v-58h150v58M248 200l90-54 90 54zM276 170l62-52 62 52M338 118v-18M248 200l-14-12M428 200l14-12M318 258v-34h40v34" />
      <path d="M590 258v-28h160v28M604 230q4-26 26-30h80q22 4 26 30M628 200l6-18h72l6 18M640 182l5-18h50l5 18M650 164l5-18h30l5 18M658 146l6-22h12l6 22M670 124V34M658 66h24M662 86h16" />
      <path d="M0 258h800" />
    </g>
    <path className="solid" d="M58 196c-30 4-42-30-16-38-8-30 32-44 46-22 20-22 56-2 42 22 30 4 24 40-6 38-12 18-52 18-66 0zM276 170l62-52 62 52-14 2-48-38-48 38zM644 182h52l-3-10h-46zM662 40l8-24 8 24zM318 258v-34q20-22 40 0v34zM648 258v-12q22-30 44 0v12z" />
  </svg>
);

export function ModeBook() {
  const [at, setAt] = useState(0);
  const [was, setWas] = useState(-1);
  const [step, setStep] = useState(0);
  const [seen, setSeen] = useState(false);
  const [ref] = useScene(500, () => setSeen(true));
  const id = IDS[at];
  const item = ITEMS[id];
  const pick = (i: number) => { if (i !== at) { setWas(at); setAt(i); } };

  return (
    <Pass ref={ref} id="protected-booking" className="pass-book" serial="DEMO-0002" href={`/bookings/new?item=${id}`} action="Book with protection" step={step} seen={seen}>
      <div className="pass-body">
        <h3>Book without worry<Dot /></h3>
        <div className="yard" aria-hidden>
          <Skyline />
          <div className="thing">
            {IDS.map((i, n) => <span key={i} data-on={n === at || undefined} data-was={n === was || undefined}><Art src={PICTURES[i]} sizes="(min-width: 56rem) 26vw, 55vw" /></span>)}
            <i className="lock"><Art src={lock} sizes="(min-width: 56rem) 8vw, 17vw" /></i>
          </div>
          <div className="scales"><Art src={scales} sizes="(min-width: 56rem) 16vw, 32vw" /></div>
          <b className="pass-stamp" data-on={step === 1 || undefined}>Host paid</b>
          <b className="pass-stamp jurors" data-on={step === 2 || undefined}>Jurors decide</b>
        </div>
      </div>

      <div className="money" aria-hidden>
        <span>You</span>
        <div><span className="run"><i>฿</i></span><em>{HOLDER[step]}</em></div>
        <span>Host</span>
      </div>

      <div className="pass-line">
        <Picker legend="What to book" names={NAMES} at={at} onPick={pick} />
        <p><Roll value={usdc(item.amount)} /> USDC{item.unit && ` ${item.unit}`}</p>
      </div>

      <Steps legend="What happens to your money" names={STEPS} at={step} punched={(i) => i === 0 || i === step} onPick={setStep} />
      <p className="pass-say" aria-live="polite">{SAYS[step]}</p>
    </Pass>
  );
}
