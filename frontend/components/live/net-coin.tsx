import "@/components/token.css";

/** Our own mark for the test network, never its real logo. */
export function NetCoin() {
  return <span className="tk-coin" data-tone="persimmon" aria-hidden>OP</span>;
}
