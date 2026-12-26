"use client";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { BookingStatusResponse, Hex } from "@ethcm/api";
import { Art, Dot, Icon, Rows } from "@/components/soi";
import passes from "@/art/passes.webp";
import { readOrder, request } from "@/lib/live/api";
import { exampleOrder, exampleTx, matchesPayout, type Payout } from "@/lib/live/demo";
import { txUrl } from "@/lib/live/chain";
import styles from "./live.module.css";

type Health = { ok: boolean; provider: string; mode: string };
type Slip = { provider: string; mode: string; verified: boolean; sandbox: boolean; amountMatches: boolean; amountThb: string };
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
  const paymentTx = receipt?.txHash ?? (id === exampleOrder ? exampleTx : undefined);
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
      <div className={styles.actions}>
        {([["Payment", paymentTx], ["Processing", record?.processingTx], ["Settlement", record?.settlementTx]] as const)
          .map(([label, hash]) => hash && /^0x[0-9a-f]{64}$/i.test(hash) && (
            <a key={label} href={txUrl(hash)} target="_blank" rel="noreferrer">{label} <Icon name="out" /></a>
          ))}
      </div>
    </section>
  );
}

function Case({ id, label }: { id: Hex; label: string }) {
  const { data, isError, refetch, isFetching } = useRead<BookingStatusResponse>(`/api/booking/${id}`);
  const ruled = data?.status === "ruled" && data.ruling !== undefined;
  return (
    <div className={styles.case}>
      <div>
        <h3>{label}</h3>
        <p role="status">{isError ? "Case unavailable" : !data ? "Reading case…" :
          <>Dispute {data.disputeId} · {ruled ? ["No decision", "Seller paid", "Payer refunded", "Payment split"][data.ruling!] : data.status}</>}</p>
      </div>
      <div className={styles.actions}>
        {ruled && <Link className="btn ink small" href={`/bookings/${id}/ruling`}>See ruling</Link>}
        <Link className="btn line small" href={`/bookings/${id}`}>Booking</Link>
        {!ruled && <button className="btn line small" disabled={isFetching} onClick={() => refetch()}>Refresh</button>}
      </div>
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
      <section>
        <span className={styles.tag}>03 / Arbitrum Sepolia</span>
        <h2>Follow a Kleros dispute</h2>
        <Case id="0x2f269ab924cd90e28ad27e45bc97b234de36b799e755f8f9550c3b5f984fc756" label="Protected booking" />
        <div className={styles.case}>
          <div><h3>Booking refund</h3><p>Dispute 262 · Arbitrum Sepolia</p></div>
          <Link className="btn ink small" href="/bookings/0x2685f9ab4549993360daefe70ed8f51fec5e8fa509d0cd16da55175b3321266d/ruling">See refund ruling</Link>
        </div>
        <Case id="0x3d401894c61019a606224249849f95597565d6ed8a5acd90181c78a7b1aa8fea" label="Agent dispute" />
      </section>
      <div className={styles.actions}>
        <Link className="btn go" href="/test-qr">Make a test QR <Icon name="qr" /></Link>
        <Link className="btn ink" href="/bookings">Try a booking <Icon name="calendar" /></Link>
      </div>
    </main>
  );
}
