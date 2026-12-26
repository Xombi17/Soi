"use client";
import { useEffect, useId, useRef, type MouseEvent } from "react";
import { calm } from "@/components/motion";
import { toast } from "@/components/toast";
import { useStore } from "@/lib/store";
import { canCover, format, payLabel, TOKEN_IDS, TOKENS, type TokenId } from "@/lib/tokens";
import "./token.css";

const TONES = ["cobalt", "persimmon", "violet", "ink"] as const;
const OURS: Record<string, (typeof TONES)[number]> = { USDC: "cobalt", USDT: "violet", DAI: "persimmon", ETH: "ink" };

/** Our own glyph for any ticker, never a token's real logo. */
export function TokenCoin({ id }: { id: string }) {
  const ticker = id.toUpperCase();
  const tone = OURS[ticker] ?? TONES[[...ticker].reduce((sum, c) => sum + c.charCodeAt(0), 0) % TONES.length];
  // First and last letter, so USDC and USDT do not look the same.
  const glyph = ticker.length > 3 ? ticker[0] + ticker[ticker.length - 1] : ticker;
  return <span className="tk-coin" data-tone={tone} data-long={glyph.length > 2 || undefined} aria-hidden>{glyph}</span>;
}

/** `usdcHave` overrides the USDC balance, for the forced low-balance demo state. */
export function TokenPicker({ usdcMicro, usdcHave }: { usdcMicro: bigint; usdcHave?: bigint }) {
  const { wallet, balances, payWith, setPayWith } = useStore();
  const sheet = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(closing.current), []);
  const title = useId();
  const have = { ...balances, USDC: usdcHave ?? wallet.usdcMicro };
  const close = () => { clearTimeout(closing.current); sheet.current?.close(); };

  // A click on the dialog element outside its box is a click on the backdrop.
  const backdrop = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target !== e.currentTarget) return;
    const box = e.currentTarget.getBoundingClientRect();
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) close();
  };
  const choose = (id: TokenId) => {
    if (id !== payWith) toast(`Paying with ${TOKENS[id].name}`, "wallet");
    setPayWith(id);
    clearTimeout(closing.current);
    // Long enough to see which row took the choice.
    if (calm()) close(); else closing.current = setTimeout(close, 120);
  };

  return (
    <>
      <button ref={trigger} type="button" className="tk-row" aria-haspopup="dialog" onClick={() => sheet.current?.showModal()}>
        <TokenCoin id={payWith} />
        <span className="tk-words"><span>{payWith === "USDC" ? "Pay with" : "Pay with (simulated swap)"}</span><b>{TOKENS[payWith].name}</b></span>
        <b className="tk-amount">{payLabel(usdcMicro, payWith)}</b>
        <svg className="tk-chevron" viewBox="0 0 24 24" aria-hidden><path d="M6 9l6 6 6-6" /></svg>
      </button>
      <dialog ref={sheet} className="sheet" aria-labelledby={title} onClick={backdrop} onClose={() => trigger.current?.focus()}>
        <h2 id={title}>Pay with</h2>
        <p>Anything other than USDC is swapped to USDC as you pay. This is simulated.</p>
        <ul className="tk-list">
          {TOKEN_IDS.map((id) => {
            const enough = canCover(have[id], usdcMicro, id);
            return (
              <li key={id}>
                <button type="button" className="tk-option" aria-pressed={id === payWith} disabled={!enough} onClick={() => choose(id)}>
                  <span className="tk-mark">
                    <TokenCoin id={id} />
                    <svg className="tk-check" viewBox="0 0 24 24" aria-hidden><path d="M5 12.5l4.5 4.5L19 7" /></svg>
                  </span>
                  <span className="tk-words"><b>{TOKENS[id].name}</b><span>You have {format(have[id], id)} {id}</span></span>
                  <span className="tk-need">{enough ? <b>{payLabel(usdcMicro, id)}</b> : <b>Not enough</b>}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <button type="button" className="btn line" onClick={close}>Close</button>
      </dialog>
    </>
  );
}
