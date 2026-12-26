import "@/components/token.css";

/** Our own mark for a test network, never its real logo. */
export function NetCoin({ side }: { side: "optimism" | "arbitrum" }) {
  return side === "optimism"
    ? <span className="tk-coin" data-tone="persimmon" aria-hidden>OP</span>
    : <span className="tk-coin" data-tone="cobalt" data-long aria-hidden>ARB</span>;
}
