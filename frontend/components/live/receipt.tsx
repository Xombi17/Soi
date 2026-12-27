"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import type { Hex, OrderResponse, Receipt } from "@ethcm/api";
import { Details } from "@/components/pay-ui";
import { Bar, Icon, Logo, Screen, Stopped } from "@/components/soi";
import { ApiFailure, readOrder, request } from "@/lib/live/api";
import { CHAIN_ID, tokenAt, txUrl } from "@/lib/live/chain";
import { matchesPayout, type Payout } from "@/lib/live/demo";
import { updatePayment, type Payment } from "@/lib/live/payments";
import { receiptFee, showRate } from "@/lib/live/quote";
import { usePayments } from "@/lib/live/use-payments";
import { shortAddress } from "./connect";
import { ReferenceDetails } from "./reference-details";

const isOrderId = (v: string | null): v is Hex => v !== null && /^0x[0-9a-fA-F]{64}$/.test(v);

export function LiveReceipt() {
  return <Suspense fallback={<Waiting />}><Found /></Suspense>;
}

const Frame = ({ children }: { children: ReactNode }) => (
  <Screen ground="blue" className="receipt">
    <Bar title="Receipt" back="/wallet" />
    <main>{children}</main>
  </Screen>
);
const Waiting = () => <Frame><h1 className="sr">Receipt</h1><p role="status">Looking for your receipt…</p></Frame>;
const toWallet = <Link className="btn paper wide" href="/wallet" transitionTypes={["back"]}>Back to wallet</Link>;

type Read = { id: Hex; order?: OrderResponse; missing?: boolean };

function Found() {
  const param = useSearchParams().get("order");
  const id = isOrderId(param) ? param : null;
  const payment = usePayments().find((p) => p.orderId.toLowerCase() === id?.toLowerCase());
  const stored = payment?.receipt;
  const [read, setRead] = useState<Read>();
  const [attempt, setAttempt] = useState(0);
  const need = id !== null && !stored;

  useEffect(() => {
    if (!need) return;
    const stop = new AbortController();
    setRead(undefined);
    readOrder(id, stop.signal).then(
      (order) => {
        if (stop.signal.aborted) return;
        setRead({ id, order });
        // So the wallet's activity agrees with what is shown here.
        if (order.status === "settled" && order.receipt) updatePayment(id, { status: "settled", receipt: order.receipt });
      },
      (error) => { if (!stop.signal.aborted) setRead({ id, missing: error instanceof ApiFailure && error.code === "TX_NOT_FOUND" }); },
    );
    return () => stop.abort();
  }, [id, need, attempt]);

  if (id && stored) return <Slip id={id} receipt={stored} payment={payment} />;
  const fresh = read?.id === id ? read : undefined;
  if (id && fresh?.order?.status === "settled" && fresh.order.receipt) return <Slip id={id} receipt={fresh.order.receipt} payment={payment} />;
  if (id && !fresh) return <Waiting />;

  const again = <button className="btn ink" onClick={() => setAttempt((n) => n + 1)}>Try again</button>;
  if (!id || fresh?.missing) return <Frame><Stopped main title="No receipt here">We found no payment for this address. Check the link, or open it from your activity.</Stopped>{toWallet}</Frame>;
  if (!fresh?.order) return <Frame><Stopped main title="Could not reach the server" action={again}>Check your connection. Your payment is not affected.</Stopped>{toWallet}</Frame>;
  if (fresh.order.status === "refunded") return <Frame><Stopped main title="This payment was refunded">The test money went back to the wallet that paid, so there is no receipt.</Stopped>{toWallet}</Frame>;
  return (
    <Frame>
      <Stopped main title="Not settled yet" action={again}>There is a receipt once the payment settles.</Stopped>
      <Link className="btn paper wide" href={`/pay?order=${id}`}>Go to the payment <Icon name="go" /></Link>
    </Frame>
  );
}

function Slip({ id, receipt, payment }: { id: Hex; receipt: Receipt; payment?: Payment }) {
  const client = usePublicClient({ chainId: CHAIN_ID });
  const [detailsOpen, setDetailsOpen] = useState(false);
  const paymentBlock = useQuery({
    queryKey: ["quick-pay-block", receipt.txHash],
    queryFn: async () => {
      if (!client) throw new Error("Network client unavailable");
      const tx = await client.getTransactionReceipt({ hash: receipt.txHash });
      const block = await client.getBlock({ blockHash: tx.blockHash });
      return { paidAt: Number(block.timestamp) * 1000, payer: tx.from };
    },
    enabled: !!client,
    staleTime: Infinity,
    retry: false,
  });
  const paidAt = paymentBlock.data && new Date(paymentBlock.data.paidAt);
  const time = paidAt?.toLocaleString("en-GB", {
    timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
  const when = paymentBlock.data?.paidAt ?? payment?.createdAt;
  const token = when === undefined ? "" : tokenAt(when);
  const payer = paymentBlock.data?.payer ?? payment?.payer;
  const fee = receiptFee(receipt);
  const payout = useQuery({
    queryKey: ["payout", id],
    queryFn: ({ signal }) => request<Payout>(`/api/order/${id}/payout`, undefined, 20_000, signal),
    enabled: detailsOpen,
    retry: false,
  });
  const record = payout.data;
  const matches = record && matchesPayout(id.toLowerCase() as Hex, receipt, record);
  const processing = matches && record?.processingTx && isOrderId(record.processingTx) ? record.processingTx : undefined;
  const settlement = matches && record?.settlementTx && isOrderId(record.settlementTx) ? record.settlementTx : undefined;
  return (
    <Frame>
      <article className="slip">
        <header><Logo /><span className="mono">{receipt.ref}</span></header>
        <h1 className="slip-amount"><span className="sr">THB equivalent </span>฿{receipt.thb}</h1>
        <dl className="slip-rows">
          <div><dt>To</dt><dd>Test treasury</dd></div>
          {payment?.scannedPromptPay && <div><dt>Scanned</dt><dd>{payment.scannedPromptPay}</dd></div>}
          <div><dt>Paid with</dt><dd>{receipt.usdc} test {token}</dd></div>
          <div><dt>Time</dt><dd>{paidAt && time ? <time dateTime={paidAt.toISOString()}>{time} ICT</time> : paymentBlock.isFetching ? "Reading block…" : "See payment transaction"}</dd></div>
        </dl>
        <Details onToggle={setDetailsOpen}>
          <dl className="slip-rows">
            {payer && <div><dt>From</dt><dd>{shortAddress(payer)}</dd></div>}
            <div><dt>Network</dt><dd>Optimism Sepolia</dd></div>
            <div><dt>Settlement</dt><dd>Confirmed on testnet</dd></div>
            <div><dt>Simulated payout</dt><dd role="status">{payout.isFetching ? "Checking…" : payout.isError ? "Record unavailable" : matches ? "Reference and hash match" : "Record needs verification"}</dd></div>
            <div><dt>Market rate</dt><dd>1 {token || "USD"} = {showRate(receipt.rate)} THB</dd></div>
            <div><dt>Our fee</dt><dd>0.4%{fee !== undefined && ` · ${fee} ${token}`}</dd></div>
          </dl>
          <ReferenceDetails rows={[
            ["Payment transaction ID", receipt.txHash, txUrl(receipt.txHash)],
            ["Order ID", id],
            ["Payout reference", receipt.ref],
            ["Payout reference hash", receipt.transRefHash],
            ["Processing transaction ID", processing, processing && txUrl(processing)],
            ["Settlement transaction ID", settlement, settlement && txUrl(settlement)],
          ]} />
          <p>Test {token || "money"} moved on a test network. The THB payout is simulated.</p>
        </Details>
        <p className="slip-warn">Never show this as proof of payment.</p>
      </article>
      {detailsOpen && !payout.isFetching && !matches && <button type="button" className="btn line wide" onClick={() => payout.refetch()}>Retry payout lookup</button>}
      {toWallet}
    </Frame>
  );
}
