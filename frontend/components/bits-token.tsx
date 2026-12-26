import { useId, useState, type CSSProperties } from "react";
import { useScene } from "@/components/bits-use";
import { TokenCoin } from "@/components/token";
import { QUICKPAY } from "@/lib/flags";
import { samplePrice } from "@/lib/money";
import { payLabel, TOKENS, type TokenId } from "@/lib/tokens";

const COINS: TokenId[] = ["ETH", "DAI", "USDT", "USDC"];
const PRICE = samplePrice(6000n, QUICKPAY === "live");

export function Pick() {
  const [{ pick, last, x, y }, set] = useState<{ pick?: TokenId; last?: TokenId; x: number; y: number }>({ x: 0, y: 0 });
  const [fan, setFan] = useState(false);
  const [ref, live] = useScene(650, () => setFan(true), () => setFan(false));
  const name = useId();

  // The colour grows from the middle of the coin that was chosen.
  const choose = (id: TokenId, coin: HTMLElement) => {
    const box = ref.current!.getBoundingClientRect(), at = coin.getBoundingClientRect();
    setFan(false);
    set((was) => ({ pick: id, last: was.pick, x: at.left + at.width / 2 - box.left, y: at.top + at.height / 2 - box.top }));
  };

  return (
    <article ref={ref} data-bit="token" data-live={live || undefined} data-pick={pick}>
      {last && <span className="bit-flood" data-coin={last} aria-hidden />}
      {pick && <span key={pick} className="bit-flood" data-coin={pick} data-grow style={{ "--x": `${x}px`, "--y": `${y}px` } as CSSProperties} aria-hidden />}
      <svg className="bit-rings" viewBox="-100 -100 200 200" aria-hidden>
        {[30, 44, 72, 86, 98].map((r) => <circle key={r} r={r} />)}
        {Array.from({ length: 12 }, (_, i) => <ellipse key={i} rx="72" ry="30" transform={`rotate(${i * 15})`} />)}
      </svg>
      <div className="bit-pic">
        <fieldset className="bit-coins" data-fan={fan || undefined}>
          <legend className="sr">Choose a token to see a sample price</legend>
          {COINS.map((id) => (
            <label key={id}>
              <input type="radio" name={name} value={id} checked={pick === id} aria-label={TOKENS[id].name} onChange={(e) => choose(id, e.currentTarget.parentElement!)} />
              <TokenCoin id={id} />
            </label>
          ))}
        </fieldset>
        <p className="bit-rate" aria-live="polite">{pick ? <><small>Sample price</small>฿60 is {payLabel(PRICE, pick)}</> : <small>Tap a coin for a sample price</small>}</p>
      </div>
      <h3>Compare token prices</h3><p>See how much of each token covers ฿60.</p>
    </article>
  );
}
