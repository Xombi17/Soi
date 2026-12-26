"use client";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { BookingStatusResponse, Hex } from "@ethcm/api";
import { Art, Dot, Icon, Rows } from "@/components/soi";
import { ReferenceDetails } from "@/components/live/reference-details";
import passes from "@/art/passes.webp";
import { readOrder, request } from "@/lib/live/api";
import { exampleOrder, exampleTx, matchesPayout, type Payout } from "@/lib/live/demo";
import { txUrl } from "@/lib/live/chain";
import { bookingTxUrl } from "@/lib/live/booking/chain";
import styles from "./live.module.css";

type Health = { ok: boolean; provider: string; mode: string };
type Slip = { provider: string; mode: string; verified: boolean; sandbox: boolean; amountMatches: boolean; amountThb: string };
const refundRulingTx = "0x8e97e5cef5faf02c850fee986d0c959d601037ee621db370e75dffafc06598e2";
const isHash = (value: unknown): value is Hex => typeof value === "string" && /^0x[0-9a-f]{64}$/i.test(value);

function useRead<T>(path: string) {
  return useQuery({
    queryKey: ["demo", path], retry: false,
    queryFn: ({ signal }) => request<T>(path, undefined, 20000, signal),
  });
}

function Bank() {
  const health = useRead<Health>("/api/bank/health");
  const ready = health.data?.ok && health.data.mode === "sandbox" && health.data.provider === "kbank";
  const check = useMutation({
    mutationFn: () => request<Slip>("/api/bank/slip/verify", {
      sendingBank: "014", transRef: "TESTREF001", expectedThb: "1.00",
    }, 20000),
  });
  const slip = check.data;
  const verified = slip?.provider === "kbank" && slip.mode === "sandbox" && slip.sandbox === true
    && slip.verified === true && slip.amountMatches === true && slip.amountThb === "1.00";
  return (
    <section id="bank-sandbox">
      <span className={styles.tag}>01 / KBank sandbox</span>
      <h2>Verify a sample slip</h2>
      <p>This checks a separate test slip against the bank’s sandbox. It cannot prove a shop was paid.</p>
      <Rows rows={[
        ["network", "Connection", health.isFetching ? "Checking…" : ready ? "Connected" : "Unavailable"],
        ["file", "Reference", <span className="mono" key="ref">TESTREF001</span>],
        ["rate", "Expected", "฿1.00"],
      ]} />
      {ready ? (
        <button className="btn go" disabled={check.isPending} onClick={() => check.mutate()}>
          {check.isPending ? "Checking…" : check.isIdle ? "Verify slip" : "Check again"} <Icon name="go" />
        </button>
      ) : <button className="btn line" disabled={health.isFetching} onClick={() => health.refetch()}>Retry connection</button>}
      <p role="status">{check.isError ? "The check failed. Please try again." : slip && (
        verified ? <b>Verified in the sandbox. ฿1.00 matches.</b> : "The sandbox did not confirm a matching slip."
      )}</p>
    </section>
  );
}

function Payment({ id }: { id: Hex }) {
  const order = useQuery({ queryKey: ["demo", "order", id], queryFn: ({ signal }) => readOrder(id, signal), retry: false });
  const receipt = order.data?.status === "settled" ? order.data.receipt : undefined;
  const payout = useRead<Payout>(`/api/order/${id}/payout`);
  const record = payout.data;
  const matches = receipt && record && matchesPayout(id, receipt, record);
  const paymentTx = isHash(receipt?.txHash) ? receipt.txHash : id === exampleOrder ? exampleTx : undefined;
  const processingTx = matches && isHash(record.processingTx) ? record.processingTx : undefined;
  const settlementTx = matches && isHash(record.settlementTx) ? record.settlementTx : undefined;
  return (
    <section>
      <span className={styles.tag}>02 / Optimism Sepolia</span>
      <h2>Trace a payment</h2>
      <p>Test USDC moves on the network. The shop payout stays simulated.</p>
      {receipt ? <>
        <Rows rows={[
          ["rate", "Shop amount", `฿${receipt.thb}`],
          ["wallet", "Settled", `${receipt.usdc} USDC`],
          ["file", "Reference", receipt.ref],
          ["check", "Payout ref and hash", payout.isError ? "Unavailable" : payout.isPending ? "Checking…" : matches ? "Match" : "Mismatch"],
        ]} />
        <strong>SIMULATED: no money was sent</strong>
        <div className={styles.actions}>
          <Link href={`/receipt?order=${id}`} className="btn ink small">View receipt</Link>
        </div>
        {payout.isError && <button className="btn line small" onClick={() => payout.refetch()}>Retry payout lookup</button>}
      </> : <>
        <p role="status">{order.isError ? "Could not load the order." : order.data ? `Order status · ${order.data.status}` : "Loading order…"}</p>
        {order.isError && record?.simulated && /^DEMO-\d+$/.test(record.ref) && <strong>{record.ref} · SIMULATED: no money was sent</strong>}
        {!order.isFetching && <button className="btn line small" onClick={() => order.refetch()}>Refresh order</button>}
      </>}
      <ReferenceDetails rows={[
        ["Order ID", id],
        ["Payment transaction", paymentTx, paymentTx && txUrl(paymentTx)],
        ["Processing transaction", processingTx, processingTx && txUrl(processingTx)],
        ["Settlement transaction", settlementTx, settlementTx && txUrl(settlementTx)],
        ["Simulated payout hash", matches ? record.transRefHash : undefined],
      ]} />
    </section>
  );
}

function Case({ id, label, expectedRuling }: { id: Hex; label: string; expectedRuling: 1 | 2 }) {
  const { data, isError, refetch, isFetching } = useRead<BookingStatusResponse>(`/api/booking/${id}`);
  const ruled = data?.status === "ruled" && data.ruling !== undefined;
  const rulingTx = ruled ? data.txHashes.at(-1) : undefined;
  return (
    <div className={styles.case}>
      <div>
        <h3>{label}</h3>
        <p role="status">{isError ? "Case unavailable" : !data ? "Reading case…" :
          <>{data.disputeId !== undefined && `Dispute ${data.disputeId} · `}{ruled ? ["No decision, seller paid", "Seller paid", "Payer refunded", "Payment split"][data.ruling!] : data.status}{ruled && data.ruling === expectedRuling && " 1.00 test USDC"}</>}</p>
      </div>
      <div className={styles.actions}>
        {ruled && <Link className="btn ink small" href={`/bookings/${id}/ruling`}>See ruling</Link>}
        <Link className="btn line small" href={`/bookings/${id}`}>Booking</Link>
        {!ruled && <button className="btn line small" disabled={isFetching} onClick={() => refetch()}>Refresh</button>}
      </div>
      {isHash(rulingTx) && <div className={styles.caseProof}><ReferenceDetails rows={[["Ruling transaction", rulingTx, bookingTxUrl(rulingTx)]]} /></div>}
    </div>
  );
}

export function Demo({ id }: { id: Hex }) {
  return (
    <main className={styles.demo}>
      <header>
        <div>
          <h1>See Soi in action<Dot /></h1>
          <p>Explore test payments and real testnet disputes without connecting a wallet.</p>
        </div>
        <Art src={passes} first sizes="(min-width: 48rem) 15rem, 22vw" />
      </header>
      <div className={styles.columns}><Bank /><Payment id={id} /></div>
      <section id="kleros">
        <span className={styles.tag}>03 / Arbitrum Sepolia</span>
        <h2>Follow a Kleros dispute</h2>
        <p>Kleros resolves disputes on protected bookings. Test USDC stays in escrow until release or a ruling. PromptPay checkout uses a separate payment flow.</p>
        <Case id="0x2f269ab924cd90e28ad27e45bc97b234de36b799e755f8f9550c3b5f984fc756" label="Protected booking" expectedRuling={1} />
        <div className={styles.case}>
          <div><h3>Booking refund</h3><p>Dispute 262 · Payer refunded 0.10 test USDC</p></div>
          <Link className="btn ink small" href="/bookings/0x2685f9ab4549993360daefe70ed8f51fec5e8fa509d0cd16da55175b3321266d/ruling">See refund ruling</Link>
          <div className={styles.caseProof}><ReferenceDetails rows={[["Ruling transaction", refundRulingTx, bookingTxUrl(refundRulingTx)]]} /></div>
        </div>
        <Case id="0x3d401894c61019a606224249849f95597565d6ed8a5acd90181c78a7b1aa8fea" label="Agent dispute" expectedRuling={2} />
      </section>
      <div className={styles.actions}>
        <Link className="btn go" href="/test-qr">Make a test QR <Icon name="qr" /></Link>
        <Link className="btn ink" href="/bookings">Try a booking <Icon name="calendar" /></Link>
      </div>
    </main>
  );
}
