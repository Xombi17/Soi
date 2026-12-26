"use client";
import Link from "next/link";
import { useState } from "react";
import cooking from "@/art/class.webp";
import passes from "@/art/passes.webp";
import scales from "@/art/scales.webp";
import scooter from "@/art/scooter.webp";
import { Picker, Segments } from "@/components/mode-pay";
import { Art, Dot, Icon } from "@/components/soi";
import { ITEMS } from "@/lib/bookings";
import { usdc } from "@/lib/money";

const IDS = ["scooter", "cooking", "tour"] as const;
const PICTURES = { scooter, cooking, tour: passes };
const STEPS = ["You book", "It happens", "It doesn't"];
const HOLDER = ["Held", "Released", "Jurors"];
const SAYS = [
  "A contract holds your money, so the host cannot take it yet.",
  "You release the payment, and the host gets paid.",
  "Report it within 24 hours and independent jurors decide who gets the money. There is a court fee.",
];
const DOME = "M3 100V62C3 24 44 3 100 3s97 21 97 59v38";

export function ModeBook() {
  const [at, setAt] = useState(0);
  const [step, setStep] = useState(0);
  const id = IDS[at];
  const item = ITEMS[id];

  return (
    <article className="mode-card mode-book" id="protected-booking">
      <div className="mode-top">
        <p className="mode-chip">Protected Booking</p>
        <Picker legend="What to book" at={at} onPick={setAt} options={IDS.map((i) => ({ name: ITEMS[i].name, shown: <Icon name={ITEMS[i].icon} /> }))} />
      </div>
      <h3>Book without worry<Dot /></h3>

      <div className="mode-scene mode-vault" data-step={step} aria-hidden>
        <div className="mode-stage">
          <svg className="mode-arch" viewBox="0 0 200 100" preserveAspectRatio="none"><path d={`${DOME}z`} /></svg>
          <div className="mode-item"><Art key={id} className="pop" src={PICTURES[id]} sizes="(min-width: 56rem) 12rem, 45vw" /></div>
          <div className="mode-scales"><Art src={scales} sizes="(min-width: 56rem) 8rem, 28vw" /></div>
          <div className="mode-cover">
            <svg viewBox="0 0 200 100" preserveAspectRatio="none"><path d={DOME} /><path className="mode-gloss" d="M20 58C23 38 38 24 58 17" /></svg>
            <i />
          </div>
          <i className="mode-plate" />
        </div>
        <div className="mode-money">
          <i className="mode-route" />
          <span>You</span><span>{HOLDER[step]}</span><span>Host</span>
          <svg className="mode-shield" viewBox="0 0 40 44">
            <path className="mode-crest" d="M20 2L4 9v11c0 10 7 18 16 22 9-4 16-12 16-22V9z" />
            <g data-on={step === 0 || undefined}><path d="M15.5 21v-3a4.5 4.5 0 019 0v3" /><rect x="13" y="21" width="14" height="11" rx="3" /></g>
            <g data-on={step === 1 || undefined}><path d="M13 22l5 5 9-10" /></g>
            <g data-on={step === 2 || undefined}><path d="M20 12v12M20 31v.5" /></g>
          </svg>
          <span className="mode-travel"><i className="mode-coin"><b>฿</b></i></span>
        </div>
      </div>

      <Segments legend="What happens to your money" options={STEPS} at={step} onPick={setStep} />
      <p className="mode-say" aria-live="polite">{SAYS[step]}</p>

      <div className="mode-foot">
        <p><small>{item.name}</small><b>{usdc(item.amount)} USDC{item.unit && <i> {item.unit}</i>}</b></p>
        <Link className="btn paper" href={`/bookings/new?item=${id}`}>Book with protection <Icon name="go" /></Link>
      </div>
    </article>
  );
}
