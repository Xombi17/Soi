"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Hex } from "@ethcm/api";
import type { PublicClient } from "viem";
import { usePublicClient, useWriteContract } from "wagmi";
import { Amount, Details, PayProgress, Simulated, when } from "@/components/pay-ui";
import { Bar, Dot, Screen, Stopped } from "@/components/soi";
import { TREASURY_ABI } from "@/lib/live/abi";
import { CHAIN_ID, findPayment, TREASURY_ADDRESS, txUrl } from "@/lib/live/chain";
import { confirmPayment } from "@/lib/live/confirm";
import { isRejected } from "@/lib/live/errors";
import { getPayment, isFinished, updatePayment, type Payment } from "@/lib/live/payments";
import { CHAIN_STATUS, refundState, settleUntilDone, slowAt, toChainOrder, type ChainOrder } from "@/lib/live/settle";
import { usePayments } from "@/lib/live/use-payments";
import { clock, useNow } from "@/lib/live/use-now";
import { baht, usdc } from "@/lib/money";
import { ConnectButton, shortAddress, useWallet } from "./connect";
import { ReferenceDetails } from "./reference-details";

const RECEIPT_WAIT_MS = 30_000;
const POLL_MS = 5_000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Stage = "confirming" | "settling" | "stuck";

const readOrderOnChain = async (client: Pick<PublicClient, "readContract">, orderId: Hex) =>
  toChainOrder(await client.readContract({ address: TREASURY_ADDRESS, abi: TREASURY_ABI, functionName: "orders", args: [orderId] }));

export function Tracking({ id, retry }: { id: Hex; retry?: () => void }) {
  const payment = usePayments().find((p) => p.orderId === id);
  const client = usePublicClient({ chainId: CHAIN_ID });
  const [stage, setStage] = useState<Stage>("confirming");
  const [round, setRound] = useState(0);
  const [slowFrom, setSlowFrom] = useState<number>();
  // A refund ends the settling loop, however it was learnt of.
  const refunded = payment?.status === "refunded";

  useEffect(() => {
    const start = getPayment(id);
    if (!client || !start || isFinished(start)) return;
    const abort = new AbortController();
    const { signal } = abort;
    setStage("confirming");
    (async () => {
      let replaced: "cancelled" | "replaced" | "repriced" | undefined;
      const confirmed = await confirmPayment({
        signal, sleep, now: Date.now,
        payment: () => getPayment(id),
        receipt: async (hash) => {
          replaced = undefined;
          const r = await client.waitForTransactionReceipt({ hash, timeout: RECEIPT_WAIT_MS, onReplaced: (x) => { replaced = x.reason; } });
          return { status: r.status, hash: r.transactionHash, replaced };
        },
        chainStatus: async () => (await readOrderOnChain(client, id)).status,
        find: () => findPayment(client as unknown as PublicClient, id),
        onHash: (txHash) => { updatePayment(id, { txHash }); },
      });
      if (signal.aborted) return;
      if (confirmed.kind === "nothing") updatePayment(id, { status: "expired" });
      if (confirmed.kind === "refunded") updatePayment(id, { status: "refunded" });
      if (confirmed.kind !== "mined") return;
      setStage("settling");
      const seen = Date.now();
      setSlowFrom(slowAt(seen));
      client.getTransactionReceipt({ hash: confirmed.hash })
        .then((r) => client.getBlock({ blockNumber: r.blockNumber }))
        .then((block) => { if (!signal.aborted) setSlowFrom(slowAt(seen, Number(block.timestamp) * 1000)); })
        .catch(() => {});
      const outcome = await settleUntilDone({
        orderId: id, txHash: confirmed.hash, signal,
        onStatus: (status) => {
          const p = getPayment(id);
          if (p && !isFinished(p) && (status === "paid" || status === "processing")) updatePayment(id, { status });
        },
      });
      // The chain's refund outranks what the server says.
      if (signal.aborted || getPayment(id)?.status === "refunded") return;
      if (outcome.status === "settled") updatePayment(id, { status: "settled", receipt: outcome.receipt });
      else if (outcome.status === "refunded") updatePayment(id, { status: "refunded" });
      // `expired` is the server's word; the contract may still hold the money, so it is not stored.
      else setStage("stuck");
    })();
    return () => abort.abort();
  }, [id, client, round, refunded]);

  if (!payment) return (
    <Screen>
      <Bar title="Quick Pay" back="/wallet" here="scan" />
      <main style={{ paddingTop: "var(--s4)" }}>
        <Stopped main title="No payment to show" action={<Link className="btn ink" href="/scan">Scan a QR</Link>}>This payment is not saved on this device.</Stopped>
      </main>
    </Screen>
  );
  return <Progress payment={payment} stage={stage} slowFrom={slowFrom} retry={retry} tryAgain={() => { setStage("confirming"); setRound((n) => n + 1); }} />;
}

type ProgressProps = { payment: Payment; stage: Stage; slowFrom?: number; retry?: () => void; tryAgain: () => void };

function Progress({ payment, stage, slowFrom, retry, tryAgain }: ProgressProps) {
  const { status, receipt, txHash, orderId } = payment;
  const done = status === "settled" && !!receipt;
  const stuck = stage === "stuck" && !isFinished(payment);
  const price = `${usdc(payment.usdc)} tUSD`;
  const now = useNow(stage === "settling" && !isFinished(payment));
  const slow = stage === "settling" && !isFinished(payment) && slowFrom !== undefined && now >= slowFrom;
  // Held here, so that a refund in progress carries over from slow to stuck.
  const refund = useRefund(payment, slow || stuck, stuck);

  // How far it got: 1 the wallet approved, 2 the contract has the money, 3 finished.
  const at = done ? 3 : stage !== "confirming" || status !== "quoted" ? 2 : txHash ? 1 : 0;

  const stopped = status === "refunded" || status === "expired" || stuck;
  const title = done ? "Payment confirmed on testnet" : status === "refunded" ? "Refunded" : status === "expired" ? "Not paid" : stuck ? "Still waiting" : at === 0 ? "Check your wallet" : "Paying test treasury";
  const line = at === 1 ? "Approved" : status === "processing" ? "Paying out in baht (simulated)" : "Money received";
  const tx = !done && txHash && <Details><ReferenceDetails rows={[["Payment transaction ID", txHash, txUrl(txHash)]]} /></Details>;

  let body: ReactNode;
  if (done) {
    body = <>
      <Amount value={receipt.thb} />
      <p className="pay-status">{title}</p>
      <p>To the test treasury, {when(payment.createdAt)}</p>
      <Simulated />
      <p className="mono">{receipt.ref}</p>
      <Details>
        <p className="pay-quiet">{receipt.usdc} test tUSD on Optimism Sepolia.</p>
        {payment.scannedPromptPay && <p className="pay-quiet">Scanned PromptPay {payment.scannedPromptPay}</p>}
        <ReferenceDetails rows={[
          ["Payment transaction ID", receipt.txHash, txUrl(receipt.txHash)],
          ["Simulated payout reference", receipt.ref],
        ]} />
      </Details>
      <div className="pay-actions">
        <Link className="btn paper wide" href="/wallet" transitionTypes={["back"]}>Done</Link>
        <Link className="btn line wide" href={`/receipt?order=${orderId}`}>See receipt</Link>
      </div>
    </>;
  } else if (stopped) {
    body = <>
      <h1>{title}<Dot /></h1>
      <p>{status === "refunded" ? `${price} is back in your wallet. The shop was never paid.`
        : status === "expired" ? (txHash ? "The payment was rejected on the network, so no tUSD moved." : "Nothing was taken from your wallet.")
        : refund.status === CHAIN_STATUS.Settled ? "The payment is settled. Try again to get your receipt."
        : refund.owed ? "The test payout is pending. The contract still holds your test tUSD."
        : "We could not finish checking this payment."}</p>
      {tx}
      <div className="pay-actions">
        {status === "refunded" ? <Link className="btn paper wide" href="/wallet" transitionTypes={["back"]}>Back to wallet</Link>
          : status === "expired" ? (retry ? <button className="btn paper wide" onClick={retry}>Get a new price</button> : <Link className="btn paper wide" href="/scan">Scan again</Link>)
          : <><button className="btn paper wide" disabled={refund.busy} onClick={tryAgain}>Try again</button>{refund.controls}</>}
      </div>
    </>;
  } else {
    body = <>
      <h1>{title}{at === 0 && <Dot />}</h1>
      <p className="pay-big">฿{baht(payment.satang)}</p>
      {at === 0 ? <>
        <p>If the payment is waiting in your wallet, approve it there. We are also looking for it on the network.</p>
        <p className="pay-quiet">If you did not approve it, nothing is taken. We can say so about a minute after the price runs out.</p>
      </> : <>
        <p className="pay-status" key={line}>{line}</p>
        <p className="pay-quiet">This can take a minute. You can leave this page and come back.</p>
        {slow && <p role="status">This is taking longer than usual. We are still trying.</p>}
      </>}
      {tx}
      {slow && <div className="pay-actions">{refund.controls}</div>}
    </>;
  }

  return (
    <Screen ground="blue" className="pay">
      <Bar title="Quick Pay" back="/wallet" here="scan" />
      <main>
        <PayProgress ring={done ? "done" : stopped ? "stopped" : "working"} view={done || stopped ? title : at === 0 ? "ask" : "working"} say={title === "Paying test treasury" ? line : title}>{body}</PayProgress>
      </main>
    </Screen>
  );
}

/** The payer's own way out: reads the order on chain while `on`, and offers the refund the contract allows. */
function useRefund(payment: Payment, on: boolean, mayExpire: boolean) {
  const { orderId, payer, expiry } = payment;
  const wallet = useWallet();
  const client = usePublicClient({ chainId: CHAIN_ID });
  const { mutateAsync: write } = useWriteContract();
  const [chain, setChain] = useState<{ order: ChainOrder; timeout: bigint }>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const now = useNow(on);

  useEffect(() => {
    if (!client || !on) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      try {
        const [order, timeout] = await Promise.all([
          readOrderOnChain(client, orderId),
          client.readContract({ address: TREASURY_ADDRESS, abi: TREASURY_ABI, functionName: "processingTimeout" }),
        ]);
        if (!live) return;
        setChain({ order, timeout });
        if (order.status === CHAIN_STATUS.Refunded) updatePayment(orderId, { status: "refunded" });
        else if (mayExpire && order.status === CHAIN_STATUS.None && Date.now() > Number(expiry) * 1000 + 60_000) updatePayment(orderId, { status: "expired" });
      } catch {
        // Try again below.
      }
      if (live) timer = setTimeout(look, POLL_MS);
    };
    look();
    return () => { live = false; clearTimeout(timer); };
  }, [client, on, mayExpire, orderId, expiry]);

  const refund = chain ? refundState(chain.order, now, chain.timeout) : undefined;
  const mine = wallet.address?.toLowerCase() === payer.toLowerCase();

  const working = useRef(false);
  const take = async () => {
    if (!client || !wallet.address || working.current) return;
    working.current = true;
    setBusy(true);
    setProblem(undefined);
    let sent = false;
    try {
      const call = { address: TREASURY_ADDRESS, abi: TREASURY_ABI, functionName: "refund", args: [orderId] } as const;
      await client.simulateContract({ ...call, account: wallet.address });
      const hash = await write({ ...call, chainId: CHAIN_ID, account: wallet.address });
      sent = true;
      // A cancel from the wallet also mines successfully, and refunds nothing.
      let dropped = false;
      const receipt = await client.waitForTransactionReceipt({ hash, onReplaced: (x) => { dropped = x.reason !== "repriced"; } });
      if (receipt.status === "success" && !dropped) updatePayment(orderId, { status: "refunded" });
      else setProblem("The refund did not go through. Try again.");
    } catch (error) {
      setProblem(isRejected(error) ? "You declined in your wallet. Nothing was sent."
        : sent ? "The refund was sent. We are still checking it."
        : "The refund did not go through. Try again in a moment.");
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  const label = `Refund ${usdc(payment.usdc)} tUSD`;
  const controls = (
    <>
      {refund?.kind === "wait" && <button className="btn paper wide" disabled>Refund in <b className="tick">{clock((refund.at - now) / 1000)}</b></button>}
      {refund?.kind === "ready" && (
        !wallet.address ? <ConnectButton className="btn paper wide">Connect wallet to refund</ConnectButton>
        : !mine ? <p>To refund, switch your wallet to {shortAddress(payer)}.</p>
        : !wallet.rightChain ? <button className="btn paper wide" onClick={() => wallet.switchChain()}>Switch network to refund</button>
        : <button className="btn paper wide" disabled={busy} aria-busy={busy} onClick={take}>{busy && <span className="spin" aria-hidden />}{label}</button>
      )}
      <p role="alert">{problem}</p>
    </>
  );
  return { status: chain?.order.status, owed: !!refund && refund.kind !== "never", busy, controls };
}
