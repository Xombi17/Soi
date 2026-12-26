"use client";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { Hex } from "@ethcm/api";
import { Art, Dot, Icon, Rows } from "@/components/soi";
import { ReferenceDetails } from "@/components/live/reference-details";
import passes from "@/art/passes.webp";
import { readOrder, request } from "@/lib/live/api";
import { exampleOrder, exampleTx, matchesPayout, type Payout } from "@/lib/live/demo";
import { txUrl } from "@/lib/live/chain";
import styles from "./live.module.css";

type Health = { ok: boolean; provider: string; mode: string };
type Slip = { provider: string; mode: string; verified: boolean; sandbox: boolean; amountMatches: boolean; amountThb: string };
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
      <span className={styles.tag}>KBank sandbox</span>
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
      <span className={styles.tag}>Optimism Sepolia</span>
      <h2>Trace a payment</h2>
      <p>Test USDC moves on Optimism Sepolia. No baht is sent to the shop.</p>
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
        ["Payout record hash", matches ? record.transRefHash : undefined],
      ]} />
    </section>
  );
}

export function Demo({ id }: { id: Hex }) {
  return (
    <main className={styles.demo}>
      <header>
        <div>
          <h1>Testnet activity<Dot /></h1>
          <p>Check a payment without connecting a wallet.</p>
        </div>
        <Art src={passes} first sizes="(min-width: 48rem) 15rem, 22vw" />
      </header>
      <Payment id={id} />
      <Bank />
      <div className={styles.actions}>
        <Link className="btn go" href="/test-qr">Make a test QR <Icon name="qr" /></Link>
      </div>
    </main>
  );
}
