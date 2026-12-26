"use client";
import { useState } from "react";
import cooking from "@/art/class.webp";
import lock from "@/art/lock.webp";
import passes from "@/art/passes.webp";
import scales from "@/art/scales.webp";
import scooter from "@/art/scooter.webp";
import { useScene } from "@/components/bits-use";
import { Roll } from "@/components/mode-morph";
import { Pass, Picker, Steps } from "@/components/mode-pay";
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

/**
 * Where the padlock hangs, in percent of the 3:2 box: always on orange, so the blue lock shows.
 * Scooter: the front apron. Cooking: the ticket, clear of the pot. Tour: the orange ticket's punched hole.
 */
const LOCK = {
  scooter: { left: "22.6%", top: "37%", width: "17%" },
  cooking: { left: "8%", top: "12.5%", width: "18%" },
  tour: { left: "20%", top: "34%", width: "17%" },
};

/** Printed line art on one ground line. The middle stays empty for the big picture, and sand fills hide the ridge. */
const Skyline = () => (
  <svg className="skyline" viewBox="0 0 800 260" preserveAspectRatio="xMidYMax meet" aria-hidden>
    <path d="M0 178L64 140L104 158L188 88L236 128L268 112L330 160M188 88L206 130M64 140L74 162M470 150L548 104L590 126L664 74L800 158M548 104L562 134" />
    <g className="solid">{[[96, 140, 30], [62, 164, 26], [130, 160, 27], [70, 132, 20], [122, 128, 20]].map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} />)}</g>
    <path className="trunk" d="M96 250V178M96 214L72 192M96 206L122 184" />
    <g className="chedi">
      <path className="solid" d="M598 226h184v24H598z" />
      <path className="sand" d="M616 204h148v22H616zM634 204C636 168 664 160 670 130H710C716 160 744 168 746 204Z" />
      <path d="M642 184H738M654 166H726" />
      <path className="solid" d="M668 116h44v14h-44z" />
      <path className="sand" d="M674 116L686 44H694L706 116Z" />
      <path d="M678 96H702M681 76H699M684 58H696M690 44V14" />
      <circle className="solid" cx="690" cy="12" r="5" />
    </g>
    <path d="M0 250H800" />
  </svg>
);

export function ModeBook() {
  const [at, setAt] = useState(0);
  const [was, setWas] = useState(-1);
  const [step, setStep] = useState(0);
  const [seen, setSeen] = useState(false);
  const [ref] = useScene(500, () => setSeen(true), () => setSeen(false));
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
            <i key={id} className="lock" style={LOCK[id]}><Art src={lock} sizes="(min-width: 56rem) 6vw, 16vw" /></i>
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
