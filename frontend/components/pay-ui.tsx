import type { CSSProperties, ReactNode } from "react";
import { Icon, type IconName } from "@/components/soi";
import "./pay-ui.css";

/** Who and how much. `children` takes the amount's place while it is still being typed. */
export function PayTo({ icon, name, sub, amount, below, children }: { icon: IconName; name: string; sub?: ReactNode; amount?: string; below?: ReactNode; children?: ReactNode }) {
  return (
    <div className="pay-to">
      <i className="pay-avatar" aria-hidden><Icon name={icon} /></i>
      <p><span className="pay-verb">Paying </span><b>{name}</b></p>
      {sub && <p className="pay-sub">{sub}</p>}
      {amount === undefined ? children : <Amount value={amount} />}
      {below}
    </div>
  );
}

/** `value` is already formatted. The type shrinks with its length, so a long amount still fits a narrow phone. */
export const Amount = ({ value }: { value: string }) => (
  <div className="pay-amount"><h1 style={{ "--n": value.length + 1 } as CSSProperties}><span className="sr">{value} Thai baht</span><span aria-hidden>฿{value}</span></h1></div>
);

export const Details = ({ children, onToggle }: { children: ReactNode; onToggle?(open: boolean): void }) => (
  <details className="pay-details" onToggle={onToggle && ((e) => onToggle(e.currentTarget.open))}>
    <summary>Details<svg viewBox="0 0 24 24" aria-hidden><path d="M6 9l6 6 6-6" /></svg></summary>
    <div>{children}</div>
  </details>
);

/** One ring for the whole payment: it spins, then closes into a tick, or stops at an alert. */
export const PayRing = ({ state }: { state: "working" | "done" | "stopped" }) => (
  <svg className="pay-ring" data-state={state} viewBox="0 0 100 100" aria-hidden>
    <circle className="pay-track" cx="50" cy="50" r="45" />
    <circle className="pay-arc" cx="50" cy="50" r="45" pathLength="100" />
    <circle className="pay-full" cx="50" cy="50" r="45" pathLength="100" />
    <circle className="pay-disc" cx="50" cy="50" r="45" />
    <path className="pay-tick" d="M30 52l13 13 27-29" pathLength="100" />
    <path className="pay-bang" d="M50 29v27M50 70v.5" />
  </svg>
);

/** The ring keeps its place while the words under it change. `say` is what a screen reader hears. */
export const PayProgress = ({ ring, view, say, children }: { ring: "working" | "done" | "stopped"; view: string; say: string; children: ReactNode }) => (
  <div className="pay-col pay-progress">
    <PayRing state={ring} />
    <div className="pay-after" key={view}>{children}</div>
    <p className="sr" role="status">{say}</p>
  </div>
);

export const Simulated = () => <p className="pay-sim">SIMULATED: no money was sent</p>;

export const when = (ms: number) => new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
