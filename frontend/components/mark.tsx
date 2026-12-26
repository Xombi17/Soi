/** The Soi icon: a winding side street in the shape of an S, ending on the brand's full stop. */
const LANE = "M38.5 18C32.5 11 12.5 12 12.5 23c0 10 27 7 27 18 0 11-20 13-28 5";

// Colours are written out: the share images cannot read the tokens in styles/tokens.css.
export const Mark = ({ size, square, className }: { size?: number; square?: boolean; className?: string }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden>
    <rect width="64" height="64" rx={square ? 0 : 15} fill="#2348ee" />
    <path d={LANE} fill="none" stroke="#fffdf7" strokeWidth="9" strokeLinecap="round" />
    <circle cx="53" cy="46" r="6" fill="#ff692c" />
  </svg>
);
