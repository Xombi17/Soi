import { ModeBook } from "@/components/mode-book";
import { ModePay } from "@/components/mode-pay";
import { Reveal } from "@/components/motion";
import { Dot } from "@/components/soi";

export function TwoModes() {
  return (
    <section className="band modes" id="modes" data-place="bazaar" aria-labelledby="modes-title">
      <Reveal className="modes-head"><h2 id="modes-title">One wallet. Two modes<Dot /></h2></Reveal>
      <Reveal className="modes-grid">
        <ModePay />
        <ModeBook />
      </Reveal>
    </section>
  );
}
