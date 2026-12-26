"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Hex, OrderResponse, Receipt } from "@ethcm/api";
import { Copy } from "@/components/live/copy";
import { Bar, Icon, Logo, Note, Screen, Stopped } from "@/components/soi";
import { ApiFailure, readOrder, request } from "@/lib/live/api";
import { BOOKING } from "@/lib/flags";
import { txUrl } from "@/lib/live/chain";
import { matchesPayout, type Payout } from "@/lib/live/demo";
import { updatePayment, type Payment } from "@/lib/live/payments";
import { showRate } from "@/lib/live/quote";
import { usePayments } from "@/lib/live/use-payments";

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
  if (fresh.order.status === "refunded") return <Frame><Stopped main title="This payment was refunded">The test USDC went back to the wallet that paid, so there is no receipt.</Stopped>{toWallet}</Frame>;
  return (
    <Frame>
      <Stopped main title="Not settled yet" action={again}>There is a receipt once the payment settles.</Stopped>
      <Link className="btn paper wide" href={`/pay?order=${id}`}>Go to the payment <Icon name="go" /></Link>
    </Frame>
  );
}

function Slip({ id, receipt, payment }: { id: Hex; receipt: Receipt; payment?: Payment }) {
  const time = payment && new Date(payment.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const payout = useQuery({
    queryKey: ["payout", id],
    queryFn: ({ signal }) => request<Payout>(`/api/order/${id}/payout`, undefined, 20_000, signal),
    retry: false,
  });
  const record = payout.data;
  const matches = record && matchesPayout(id.toLowerCase() as Hex, receipt, record);
  const settlement = matches && record?.settlementTx;
  return (
    <Frame>
      <article className="slip">
        <header><Logo /><span className="mono">{receipt.ref}</span></header>
        <h1 className="slip-amount"><span className="sr">Test receipt for </span>฿{receipt.thb}</h1>
        <p className="stamp"><b>SIMULATED:</b> no money was sent</p>
        <dl className="slip-rows">
          <div><dt>Shop</dt><dd>Demo shop{payment?.maskedId && ` ${payment.maskedId}`}</dd></div>
          <div><dt>Settlement</dt><dd>Confirmed on testnet</dd></div>
          <div><dt>Simulated payout</dt><dd role="status">{payout.isFetching ? "Checking…" : payout.isError ? "Record unavailable" : matches ? "Reference and hash match" : "Record needs verification"}</dd></div>
          <div><dt>In USDC</dt><dd>{receipt.usdc}</dd></div>
          <div><dt>Market rate</dt><dd>1 USDC = {showRate(receipt.rate)} THB</dd></div>
          <div><dt>Our fee</dt><dd>0.4%, in the price</dd></div>
          {time && <div><dt>Time</dt><dd>{time}</dd></div>}
        </dl>
        <div className="slip-foot"><Note icon="alert">Demo receipt for testnet USDC and a simulated THB payout.</Note></div>
      </article>
      <a className="btn line wide" style={{ marginTop: 0 }} href={txUrl(receipt.txHash)} target="_blank" rel="noreferrer">See the test payment on the explorer <Icon name="out" /></a>
      {settlement && /^0x[0-9a-f]{64}$/i.test(settlement) && <a className="btn line wide" href={txUrl(settlement)} target="_blank" rel="noreferrer">See settlement on the explorer <Icon name="out" /></a>}
      {!payout.isFetching && !matches && <button type="button" className="btn line wide" onClick={() => payout.refetch()}>Retry payout lookup</button>}
      <p style={{ textAlign: "center" }}>Test USDC moved on a test network. The shop was not paid.</p>
      {BOOKING === "live" && <Link className="btn paper wide" href={`/demo?order=${id}#bank-sandbox`}>Verify a sample sandbox slip</Link>}
      <Copy text={receipt.ref} label="Copy reference" className="btn line small copy" />
      {toWallet}
    </Frame>
  );
}
