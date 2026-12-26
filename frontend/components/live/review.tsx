"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import type { Hex } from "@ethcm/api";
import { useQuery } from "@tanstack/react-query";
import { formatUnits, parseEther } from "viem";
import { usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { Details, PayTo } from "@/components/pay-ui";
import { Bar, Icon, Note, Rows, Screen, Stopped } from "@/components/soi";
import { TokenCoin } from "@/components/token";
import { MAX_USDC_MICRO } from "@/lib/config";
import { demoPayload } from "@/lib/qr";
import { TREASURY_ABI, USDC_ABI } from "@/lib/live/abi";
import { ApiFailure, request as apiRequest, requestQuote, type ApiFailureCode } from "@/lib/live/api";
import { CHAIN_ID, TREASURY_ADDRESS, USDC_ADDRESS } from "@/lib/live/chain";
import { isRejected, mentions } from "@/lib/live/errors";
import { removePayment, savePayment, updatePayment } from "@/lib/live/payments";
import { allowanceFor, checkPreview, type Preview, checkQuote, MIN_PAY_SECONDS, payArgs, REQUOTE_SECONDS, secondsLeft, showRate, type CheckedQuote } from "@/lib/live/quote";
import { clearScanned, saveScanned, type Scanned } from "@/lib/live/scanned";
import { clock, useNow } from "@/lib/live/use-now";
import { baht, parseBaht, usdc } from "@/lib/money";
import { thaiPhone } from "@/lib/live/qr-details";
import styles from "./qr-details.module.css";
import { parsePromptPay } from "@ethcm/qr";
import { ConnectButton, shortAddress, useWallet } from "./connect";
import { MoveLink } from "./move-link";
import { Unfinished } from "./unfinished";

const MIN_ETH = parseEther("0.0001");
const LAG_MS = 10_000;
const ALLOWANCE_WAIT_MS = 60_000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Price = { key: string; quote?: CheckedQuote; error?: ApiFailureCode };
/** `calm` marks a next step rather than something gone wrong: it is drawn as a line and a button. */
type Problem = { title: string; body: ReactNode; action?: ReactNode; calm?: boolean };

export function Review({ scanned, onTestShop, onSent }: {
  scanned: Scanned;
  onTestShop: (satang: bigint) => void;
  onSent: (orderId: Hex) => void;
}) {
  const wallet = useWallet();
  const { address, rightChain } = wallet;
  const client = usePublicClient({ chainId: CHAIN_ID });
  const { mutateAsync: write } = useWriteContract();

  // The amount in the QR, or the one typed for a QR that has none.
  const [qr] = useState(() => parsePromptPay(scanned.payload));
  const fixed = qr.ok ? qr.amountSatang : null;
  const testShop = scanned.payload === demoPayload(fixed);
  const originalPayload = testShop ? scanned.originalPayload : undefined;
  const [decoded] = useState(() => originalPayload ? parsePromptPay(originalPayload) : qr);
  const [satang, setSatang] = useState(fixed ?? scanned.satang);
  const [revealed, setRevealed] = useState(false);
  const phone = decoded.ok && revealed && thaiPhone(decoded.target);
  const [typed, setTyped] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [price, setPrice] = useState<Price>();
  const [busy, setBusy] = useState<"allow" | "pay">();
  const [asked, setAsked] = useState<Hex>();
  const [declined, setDeclined] = useState(false);
  const [failure, setFailure] = useState<string>();

  const reviewId = useId();
  const preview = useQuery({
    queryKey: ["preview", reviewId, satang?.toString()],
    enabled: satang !== null,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      if (satang === null) throw new Error("Missing amount");
      const result = await apiRequest<Preview>("/api/quote/preview", {
        qrPayload: scanned.payload, thbAmount: formatUnits(satang, 2),
      }, 20000, signal);
      return checkPreview(result, satang);
    },
  });
  const estimate = preview.data;
  const key = estimate?.eligible && address && rightChain && satang !== null ? `${address}|${satang}|${attempt}` : undefined;
  const current = price && price.key === key ? price : undefined;
  const quote = current?.quote;
  const unavailable = estimate && (!estimate.eligible || current?.error === "NOT_ALLOWED" || current?.error === "OVER_CAP");

  // Holds the request so an effect that runs twice asks once: the API counts every quote.
  const request = useRef<{ key: string; answer: Promise<Price> }>(undefined);
  useEffect(() => {
    if (!key || !address || satang === null) return;
    if (request.current?.key !== key) {
      const answer = requestQuote({ qrPayload: scanned.payload, thbAmount: formatUnits(satang, 2), payer: address })
        .then((response): Price => ({ key, quote: checkQuote(response, { payer: address, satang, now: Date.now() }) }))
        .catch((error): Price => ({ key, error: error instanceof ApiFailure ? error.code : "CHAIN_ERROR" }));
      request.current = { key, answer };
    }
    let on = true;
    request.current.answer.then((p) => { if (on) setPrice(p); });
    return () => { on = false; };
  }, [key, address, satang, scanned.payload]);

  const allowance = useReadContract({ address: USDC_ADDRESS, abi: USDC_ABI, functionName: "allowance", args: address && [address, TREASURY_ADDRESS], chainId: CHAIN_ID, query: { enabled: !!address && rightChain } });

  // What was just read after an approval: the next read may come from a node that is behind.
  const [approved, setApproved] = useState<{ payer: Hex; amount: bigint }>();
  const now = useNow(!!quote);
  const left = quote ? secondsLeft(quote.expiry, now) : 0;

  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  // State alone lets a second tap in before the button redraws.
  const working = useRef(false);
  const act = async (kind: "allow" | "pay", work: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setBusy(kind);
    setDeclined(false);
    setFailure(undefined);
    try {
      await work();
    } finally {
      working.current = false;
      setBusy(undefined);
    }
  };
  const again = () => { setDeclined(false); setFailure(undefined); setAttempt((n) => n + 1); };

  const allow = (q: CheckedQuote) => act("allow", async () => {
    if (!client) return;
    try {
      const hash = await write({ address: USDC_ADDRESS, abi: USDC_ABI, functionName: "approve", args: [TREASURY_ADDRESS, allowanceFor(q.tokenAmount)], chainId: CHAIN_ID, account: q.payer });
      const receipt = await client.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("approve reverted");
      // The public RPC can answer from before a block that is already mined.
      for (const until = Date.now() + ALLOWANCE_WAIT_MS; ; await sleep(2_000)) {
        const allowed = await client.readContract({ address: USDC_ADDRESS, abi: USDC_ABI, functionName: "allowance", args: [q.payer, TREASURY_ADDRESS] }).catch(() => 0n);
        if (allowed >= q.tokenAmount) { setApproved({ payer: q.payer, amount: allowed }); break; }
        if (Date.now() >= until) throw new Error("allowance not seen");
      }
      await allowance.refetch();
      if (secondsLeft(q.expiry, Date.now()) < REQUOTE_SECONDS) again();
    } catch (error) {
      if (isRejected(error)) setDeclined(true);
      else setFailure("The approval did not go through. No USDC moved.");
      allowance.refetch();
    }
  });

  const pay = (q: CheckedQuote) => act("pay", async () => {
    if (!client || secondsLeft(q.expiry, Date.now()) < MIN_PAY_SECONDS) return;
    const call = { address: TREASURY_ADDRESS, abi: TREASURY_ABI, functionName: "payPromptPay", args: payArgs(q) } as const;
    try {
      for (const until = Date.now() + LAG_MS; ; await sleep(2_000)) {
        try {
          await client.simulateContract({ ...call, account: q.payer });
          break;
        } catch (error) {
          if (!mentions(error, /allowance/i) || Date.now() >= until) throw error;
        }
      }
    } catch (error) {
      setFailure(mentions(error, /EnforcedPause/) ? "Payments are paused right now. Nothing was sent." : "This payment would not go through. Nothing was sent.");
      return;
    }
    if (!mounted.current || secondsLeft(q.expiry, Date.now()) < MIN_PAY_SECONDS) return;

    savePayment({ orderId: q.orderId, payer: q.payer, satang: q.thbSatang, usdc: q.tokenAmount, rate: q.rate.thbPerUsdc, maskedId: q.maskedId, expiry: q.expiry, createdAt: Date.now(), status: "quoted" });
    // From here the payment may be sent: a reload has to find it, not offer to pay again.
    clearScanned();
    setAsked(q.orderId);
    try {
      const hash = await write({ ...call, chainId: CHAIN_ID, account: q.payer });
      updatePayment(q.orderId, { txHash: hash });
    } catch (error) {
      if (isRejected(error)) {
        removePayment(q.orderId);
        saveScanned({ ...scanned, satang: q.thbSatang });
        setAsked(undefined);
        setDeclined(true);
        return;
      }
      // Anything else may have reached the network. The next screen finds out.
    }
    if (mounted.current) onSent(q.orderId);
  });

  const enter = (e: FormEvent) => {
    e.preventDefault();
    const value = parseBaht(typed);
    if (value === null) return setFailure("Type an amount in baht, like 20 or 20.50.");
    setFailure(undefined);
    setSatang(value);
    saveScanned({ ...scanned, satang: value });
  };

  const scanAgain = <Link className="btn ink" href="/scan" transitionTypes={["back"]}>Scan another QR</Link>;
  const retryPrice = <button className="btn ink" onClick={again}>Try again</button>;
  const priceError = (code: ApiFailureCode): Problem =>
    code === "BAD_QR" ? { title: "This is not a supported QR", body: "Nothing was sent.", action: scanAgain }
    : code === "BUSY" ? { title: "The server is busy", body: "Try again in a minute. Nothing was sent.", action: retryPrice }
    : { title: "No price yet", body: "Could not get a price, try again. Nothing was sent.", action: retryPrice };

  const recheck = <button className="btn line" onClick={() => wallet.refresh()}>Check again</button>;
  const topUp = (hash: string, label: string) => <><Link className="btn ink" href={`/top-up${hash}`}>{label}</Link>{recheck}</>;

  // One blocking problem at a time, in the order the person can fix them.
  let waiting: string | undefined;
  let problem: Problem | undefined;
  if (satang === null) problem = undefined;
  else if (!estimate) {
    if (preview.isError) problem = {
      title: "Rate unavailable", body: "Check your connection or scan another PromptPay QR.",
      action: <><button className="btn ink" onClick={() => preview.refetch()}>Try again</button>{scanAgain}</>,
    };
    else waiting = "Getting the exchange rate";
  }
  else if (unavailable) problem = undefined;
  else if (!wallet.ready) waiting = "Checking your wallet";
  else if (!address) problem = { title: "Connect your wallet", body: "Connect to request a testnet quote for this QR. The price may change.", action: <ConnectButton />, calm: true };
  else if (!rightChain) problem = { title: "Wrong network", body: "This payment uses Optimism Sepolia, a test network. Nothing was sent.", action: <button className="btn ink" onClick={async () => { setFailure(undefined); if (!(await wallet.switchChain())) setFailure("The network did not change. Switch to Optimism Sepolia in your wallet."); }}>Switch network</button> };
  else if (!current) waiting = "Getting the price";
  else if (current.error) problem = priceError(current.error);
  else if (quote) {
    if (left < MIN_PAY_SECONDS) problem = { title: "This price has run out", body: "Nothing was sent. Get a new price to continue.", action: <button className="btn ink" onClick={again}>Get a new price</button> };
    else if (wallet.failed || allowance.isError) problem = { title: "Could not read your wallet", body: "Nothing was sent.", action: <button className="btn ink" onClick={() => { wallet.refresh(); allowance.refetch(); }}>Check again</button> };
    else if (wallet.usdc === undefined || wallet.eth === undefined || allowance.data === undefined) waiting = "Checking your wallet";
    else if (wallet.usdc < quote.tokenAmount) problem = { title: `You need ${usdc(quote.tokenAmount - wallet.usdc)} more test USDC`, body: "Nothing was sent.", action: <><MoveLink to="optimism" short={quote.tokenAmount - wallet.usdc} />{topUp("", "Get test USDC")}</> };
    else if (wallet.eth < MIN_ETH) problem = { title: "You need a little test ETH", body: "The network fee is paid in ETH, not USDC. Nothing was sent.", action: topUp("#gas", "Get test ETH") };
    else if (declined) problem = { title: "You declined in your wallet", body: "Nothing was sent. You can try again while the price holds.", action: <button className="btn ink" onClick={() => setDeclined(false)}>Try again</button> };
  }
  // A step in progress keeps its button, whatever the clock says meanwhile.
  if (busy) { problem = undefined; waiting = undefined; }
  const needsAllowance = !!quote && allowance.data !== undefined && allowance.data < quote.tokenAmount
    && !(approved && approved.payer === quote.payer && approved.amount >= quote.tokenAmount);

  const kind = qr.ok ? { phone: "Phone", nationalId: "National ID", ewallet: "E-wallet" }[qr.target.type] : "";
  const who = {
    icon: "qr" as const, name: testShop ? "Demo shop" : "PromptPay recipient",
    sub: originalPayload ? "The scanned recipient receives nothing" : qr.ok ? `${kind} ${qr.maskedId}` : undefined,
  };
  const facts = decoded.ok && (
    <div className={styles.details}>
      <b>{originalPayload ? "Original scanned PromptPay QR" : testShop ? "Demo shop QR" : "Scanned PromptPay QR"}</b>
      <p>{decoded.dynamic ? "Dynamic" : "Static"} QR · Thailand · THB (764) · CRC verified</p>
      <p>{decoded.amountSatang === null ? "No preset amount. Amount entered separately in baht." : `Preset amount ฿${baht(decoded.amountSatang)}`}</p>
      {!testShop && estimate && <p>The demo API accepted this QR for a THB estimate.</p>}
      {originalPayload && <p>{{ phone: "Phone", nationalId: "National ID", ewallet: "E-wallet" }[decoded.target.type]} {decoded.maskedId} · Recipient name unverified</p>}
      <p>{testShop ? "Test USDC goes to the demo treasury." : "Recipient name unverified."}{originalPayload && " The scanned recipient receives nothing."}</p>
      <button type="button" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>
        {revealed ? "Hide ID and payload" : "Show ID and payload"}
      </button>
      {revealed && (
        <dl>
          {phone && <><dt>Phone number</dt><dd>{phone}</dd></>}
          <dt>Encoded PromptPay ID</dt><dd className="mono">{decoded.target.value}</dd>
          <dt>Raw payload</dt><dd className="mono">{(originalPayload ?? scanned.payload).trim()}</dd>
        </dl>
      )}
    </div>
  );
  const rows: Parameters<typeof Rows>[0]["rows"] = quote ? [
    ["network", "Network", "Optimism Sepolia (test)"],
    ["rate", "Market rate", `1 USDC = ${showRate(quote.rate.thbPerUsdc)} THB`],
    ["fee", "Our fee", "0.4%, in the price"],
    ["wallet", "Total", `${usdc(quote.tokenAmount)} USDC`],
  ] : estimate ? [
    ["network", "Network", "Optimism Sepolia (test)"],
    ["rate", estimate.rate.source === "fallback" ? "Fallback rate" : "Market rate", `1 USDC = ${showRate(estimate.rate.thbPerUsdc)} THB`],
    ["wallet", "Before fee", `${formatUnits(estimate.total - estimate.fee, 6)} USDC`],
    ["fee", "Fee (0.4%)", `${formatUnits(estimate.fee, 6)} USDC`],
    ["wallet", "Estimated total", `${formatUnits(estimate.total, 6)} USDC`],
  ] : [];
  if (quote && left >= MIN_PAY_SECONDS) rows.push(["clock", "Price held for", <span key="t" className="tick">{clock(left)}</span>]);
  if (address) rows.push(["wallet", "Paying from", shortAddress(address)]);

  return (
    <Screen className="pay">
      <Bar title="Review" back="/scan" here="scan" />
      <main>
        <section className="pay-col">
          <Unfinished />
          {satang === null ? (
            <form onSubmit={enter} noValidate>
              <PayTo {...who}>
                <label className="pay-input" style={{ "--n": Math.max(1, typed.length) + 1 } as CSSProperties}>
                  <span aria-hidden>฿</span><span className="sr">Amount in baht</span>
                  <input autoFocus inputMode="decimal" autoComplete="off" placeholder="0" value={typed} onChange={(e) => setTyped(e.target.value)} style={{ width: `${Math.max(1, typed.length)}ch` }} />
                </label>
              </PayTo>
              {facts && <Details>{facts}</Details>}
              <div className="pay-dock">
                <p className="pay-line pay-low" role="alert">{failure}</p>
                <button className="btn go wide">Continue <Icon name="go" /></button>
              </div>
            </form>
          ) : (
            <>
              <PayTo {...who} amount={baht(satang)} below={<>
                {(quote || estimate) && <p className="pay-usdc">{quote ? usdc(quote.tokenAmount) : `About ${usdc(estimate!.total)}`} USDC</p>}
                {fixed === null && !busy && <button type="button" className="pay-link" onClick={() => { setTyped(""); setSatang(null); }}>Change the amount</button>}
              </>} />
              <Details>
                {rows.length > 0 && <Rows rows={rows} />}
                {facts}
              </Details>
              <div className="pay-dock">
                {address && !unavailable && (
                  <div className="tk-row">
                    <TokenCoin id="USDC" />
                    <span className="tk-words"><span>Pay with</span><b>USDC</b></span>
                    <span className="tk-amount mono">{shortAddress(address)}</span>
                  </div>
                )}
                {unavailable && estimate && <>
                  {estimate.total > MAX_USDC_MICRO || current?.error === "OVER_CAP" ? <>
                    <Note>Test payments are limited to 5 USDC. Choose a smaller amount.</Note>
                    {fixed !== null && <Link className="btn go wide" href="/test-qr">Make a smaller test QR</Link>}
                  </> : testShop ? (
                    <Note>The demo shop is unavailable. No money was sent.</Note>
                  ) : <>
                    <p className="pay-line">The scanned recipient receives nothing. Test USDC goes to the demo treasury.</p>
                    <button type="button" className="btn go wide" onClick={() => onTestShop(satang)}>Use test shop · ฿{baht(satang)}</button>
                  </>}
                  <Link className="btn line wide" href="/scan">Scan another QR</Link>
                </>}
                <div role="alert">
                  {problem && (problem.calm ? <><p className="pay-line">{problem.body}</p>{problem.action}</> : <Stopped title={problem.title} action={problem.action}>{problem.body}</Stopped>)}
                  {failure && !busy && <p className="note" data-loud><Icon name="alert" /><span>{failure}</span></p>}
                </div>
                {!problem && !unavailable && (
                  <>
                    {estimate && <p className="pay-line">Test USDC, no value. The shop will not be paid.</p>}
                    {!busy && needsAllowance && <p className="pay-line">Two steps: allow the USDC, then pay.</p>}
                    {quote && left >= MIN_PAY_SECONDS && left < 30 && <p className="pay-line pay-low" role="timer">Price runs out in {clock(left)}</p>}
                    {waiting || !quote ? <button className="btn go wide" disabled aria-busy>{waiting ?? "Getting the price"} <span className="spin" aria-hidden /></button>
                      : busy === "allow" || (!busy && needsAllowance) ? <button className="btn go wide" disabled={!!busy} aria-busy={!!busy} onClick={() => allow(quote)}>{busy ? <>Allowing USDC <span className="spin" aria-hidden /></> : <>Allow {usdc(allowanceFor(quote.tokenAmount))} USDC <Icon name="go" /></>}</button>
                      : <button className="btn go wide" disabled={!!busy} aria-busy={!!busy} onClick={() => pay(quote)}>{busy ? <>{asked ? "Confirm in your wallet" : "Checking the payment"} <span className="spin" aria-hidden /></> : <>Pay ฿{baht(satang)} <Icon name="go" /></>}</button>}
                    {busy === "allow" && <p className="pay-line" role="status">Approve in your wallet. This can take a minute. If your wallet app does not open, open it yourself.</p>}
                    {asked && busy === "pay" && <><p className="pay-line" role="status">If your wallet app does not open, open it yourself.</p><Link className="btn line" href={`/pay?order=${asked}`}>Already confirmed? Check the payment</Link></>}
                  </>
                )}
              </div>
            </>
          )}
        </section>
      </main>
    </Screen>
  );
}
