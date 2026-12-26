import type { Spot } from "@/lib/flow/view";
import type { FlowId } from "@/lib/flow/types";

/** Flat drawings in one hand: a 100 by 100 field, ink outline, palette fills. */
const Traveller = () => (
  <>
    <rect x="12" y="44" width="16" height="30" fill="var(--persimmon)" />
    <path d="M24 96V58a18 18 0 0118-18h4a18 18 0 0118 18v38z" fill="var(--cobalt)" />
    <circle cx="44" cy="22" r="17" fill="var(--sand)" />
    <path d="M56 60l14 12 6-6" fill="none" />
    <rect x="68" y="40" width="24" height="38" fill="var(--ink)" />
    <rect x="73" y="47" width="14" height="22" fill="var(--persimmon)" stroke="none" />
  </>
);
const Shop = () => (
  <>
    <rect x="10" y="44" width="80" height="52" fill="var(--card)" />
    <rect x="20" y="4" width="60" height="22" fill="var(--ink)" />
    <text x="50" y="21" textAnchor="middle" fill="#fff" stroke="none" fontSize="17" fontWeight="900">SHOP</text>
    <path d="M6 28h88l2 20H4z" fill="var(--card)" />
    <path d="M24 28h17l-1 20H22zM59 28h17l2 20H60z" fill="var(--persimmon)" />
    <rect x="20" y="62" width="24" height="34" fill="var(--cobalt)" />
    <rect x="54" y="62" width="26" height="20" fill="var(--sand)" />
  </>
);
const PriceTag = () => (
  <>
    <rect x="14" y="4" width="52" height="92" fill="var(--ink)" />
    <rect x="20" y="14" width="40" height="70" fill="var(--card)" stroke="none" />
    <path d="M25 22h12v12H25zM43 22h12v12H43zM25 40h12v12H25zM43 40h5v5h-5zM50 47h5v5h-5z" fill="var(--ink)" stroke="none" />
    <path d="M46 62h30l20 14-20 14H46z" fill="var(--persimmon)" />
    <text x="64" y="84" textAnchor="middle" stroke="none" fontSize="21" fontWeight="900" fill="var(--ink)">฿</text>
  </>
);
const Calendar = () => (
  <>
    <rect x="8" y="14" width="84" height="80" fill="var(--card)" />
    <rect x="8" y="14" width="84" height="22" fill="var(--persimmon)" />
    <path d="M28 4v18M72 4v18" fill="none" strokeWidth="8" />
    <path d="M28 64l15 15 30-30" fill="none" stroke="var(--cobalt)" strokeWidth="11" />
  </>
);
const Safe = ({ open }: { open: boolean }) => (
  <>
    <path d="M18 90v8h12v-8M70 90v8h12v-8" fill="var(--ink)" />
    <rect x="8" y="6" width="84" height="84" fill="var(--cobalt)" />
    {open ? (
      <>
        <rect x="20" y="18" width="60" height="60" fill="var(--ink)" />
        <path d="M22 66h56" fill="none" stroke="var(--sand)" />
        <path d="M80 18l18-8v80l-18-12z" fill="var(--sand)" />
      </>
    ) : (
      <>
        <rect x="18" y="16" width="64" height="64" fill="var(--sand)" />
        <circle cx="46" cy="48" r="18" fill="var(--card)" />
        <path d="M46 34v10M46 52v10M32 48h10M50 48h10" fill="none" />
        <path d="M71 36v24" fill="none" strokeWidth="8" />
      </>
    )}
  </>
);
const Payout = () => (
  <>
    <rect x="20" y="14" width="76" height="42" fill="var(--persimmon)" />
    <circle cx="58" cy="35" r="14" fill="var(--card)" />
    <text x="58" y="43" textAnchor="middle" stroke="none" fontSize="22" fontWeight="900" fill="var(--ink)">฿</text>
    <path d="M4 62h18v34H4z" fill="var(--cobalt)" />
    <path d="M22 66l18-10h20a7 7 0 010 14H46l28 1 16-9c8-2 11 7 4 12L68 92H22z" fill="var(--sand)" />
  </>
);
const Host = () => (
  <>
    <path d="M8 90V52a14 14 0 0128 0v38z" fill="var(--cobalt)" />
    <circle cx="22" cy="22" r="14" fill="var(--sand)" />
    <path d="M44 78h30l8-34h8v34H44z" fill="var(--persimmon)" />
    <path d="M44 78c0-22 28-22 28 0M90 44l-6-14H72" fill="var(--persimmon)" />
    <path d="M46 56h26" fill="none" strokeWidth="9" />
    <circle cx="52" cy="84" r="11" fill="var(--card)" />
    <circle cx="86" cy="84" r="11" fill="var(--card)" />
  </>
);
const Jurors = () => (
  <>
    <path d="M50 4v24M30 10h40" fill="none" />
    <path d="M22 22a8 8 0 0016 0zM62 22a8 8 0 0016 0z" fill="var(--persimmon)" />
    {[18, 50, 82].map((x) => (
      <g key={x}>
        <path d={`M${x - 14} 74v-12a14 14 0 0128 0v12z`} fill="var(--cobalt)" />
        <circle cx={x} cy="41" r="10" fill="var(--sand)" />
      </g>
    ))}
    <rect x="2" y="70" width="96" height="26" fill="var(--sand)" />
  </>
);

export function Picture({ spot, flow, open }: { spot: Spot; flow: FlowId; open: boolean }) {
  return (
    <g stroke="var(--ink)" strokeWidth="3.5" strokeLinejoin="miter">
      {spot === "traveller" ? <Traveller />
        : spot === "seller" ? (flow === "pay" ? <Shop /> : <Host />)
          : spot === "price" ? (flow === "pay" ? <PriceTag /> : <Calendar />)
            : spot === "safe" ? <Safe open={open} />
              : spot === "payout" ? <Payout /> : <Jurors />}
    </g>
  );
}
