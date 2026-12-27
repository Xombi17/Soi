"use client";
import Link from "next/link";
import { useState } from "react";
import { formatUnits } from "viem";
import { Bar, Dot, Screen, Tabs } from "@/components/soi";
import { exportActivityCsv } from "@/lib/account/wallets";
import { QUICKPAY } from "@/lib/flags";
import { dayHeading, dayKey, inPeriod, matches, ofKind, spending, type Entry, type Filter, type Period } from "@/lib/live/history";
import type { Payment } from "@/lib/live/payments";
import { baht, usdc } from "@/lib/money";
import { Row, useHistory } from "./history";
import { WalletsPanel } from "./wallets-panel";

const PERIODS: [Period, string][] = [["week", "7 days"], ["month", "This month"], ["all", "All"]];
const FILTERS: [Filter, string][] = [["all", "All"], ["payments", "Payments"], ["bookings", "Bookings"], ["bridge", "Bridge"], ["refunds", "Refunds"]];

export default function LiveActivity() {
  const { entries, payments, now, serverOn, hasMore, loadingMore, loadMore } = useHistory();
  const [period, setPeriod] = useState<Period>("all");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportProblem, setExportProblem] = useState(false);
  const shown = entries.filter((e) => inPeriod(e.at, period, now) && ofKind(e, filter) && matches(e, query));
  const days = new Map<string, Entry[]>();
  for (const e of shown) days.set(dayKey(e.at), [...(days.get(dayKey(e.at)) ?? []), e]);
  const clear = () => { setQuery(""); setFilter("all"); setPeriod("all"); };
  const download = async () => {
    if (exporting) return;
    setExporting(true);
    setExportProblem(false);
    try {
      const csv = await exportActivityCsv();
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "activity.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setExportProblem(true);
    } finally {
      setExporting(false);
    }
  };
  return (
    <Screen className="split history">
      <Bar here="activity" />
      <main>
        <section className="split-lead">
          <h1>Activity<Dot /></h1>
          <p className="history-quiet">
            {serverOn
              ? "Payments, bookings and bridge follow your linked wallets and sync across devices."
              : "Payments and bookings stay in this browser; bridge history follows the connected wallet."}
          </p>
          {serverOn && (
            <div className="activity-actions">
              <button type="button" className="btn line small" disabled={exporting} aria-busy={exporting} onClick={download}>
                {exporting ? "Preparing…" : "Export CSV"}
              </button>
              {exportProblem && <span className="history-quiet" role="alert">Could not export. Try again.</span>}
            </div>
          )}
          <WalletsPanel />
          <Choice<Period> label="Period" name="period" options={PERIODS} value={period} onChange={setPeriod} />
          {QUICKPAY === "live" && <Summary payments={payments.filter((p) => inPeriod(p.createdAt, period, now))} />}
        </section>
        <section className="split-body">
          {entries.length === 0 ? <p className="empty">Nothing yet. No shop nearby? <Link href="/test-qr">Make a test QR</Link> and pay it.</p> : (
            <>
              <label className="field"><span>Search</span><input type="search" value={query} placeholder="Amount, item, reference" autoComplete="off" onChange={(e) => setQuery(e.target.value)} /></label>
              <Choice<Filter> label="Show" name="kind" options={FILTERS} value={filter} onChange={setFilter} />
              <p className="sr" role="status">{shown.length} {shown.length === 1 ? "entry" : "entries"}</p>
              {shown.length === 0 ? (
                <div className="history-none"><p>Nothing matches.</p><button type="button" className="btn line small" onClick={clear}>Clear</button></div>
              ) : (
                <>
                  <p className="history-quiet">Times are in Thailand time.</p>
                  {[...days].map(([day, list]) => (
                    <div key={day}>
                      <h2>{dayHeading(list[0].at, now)}</h2>
                      <ul className="activity">{list.map((e) => <Row key={e.kind + e.id} entry={e} time />)}</ul>
                    </div>
                  ))}
                  {hasMore && (
                    <p className="activity-actions">
                      <button type="button" className="btn line small" disabled={loadingMore} aria-busy={loadingMore} onClick={loadMore}>
                        {loadingMore ? "Loading…" : "Load more"}
                      </button>
                    </p>
                  )}
                </>
              )}
            </>
          )}
        </section>
      </main>
      <Tabs here="activity" />
    </Screen>
  );
}

function Choice<T extends string>({ label, name, options, value, onChange }: { label: string; name: string; options: [T, string][]; value: T; onChange(v: T): void }) {
  return (
    <fieldset className="choice">
      <legend className="sr">{label}</legend>
      {options.map(([id, words]) => (
        <label key={id}><input type="radio" name={name} checked={value === id} onChange={() => onChange(id)} /><span>{words}</span></label>
      ))}
    </fieldset>
  );
}

function Summary({ payments }: { payments: readonly Payment[] }) {
  const { satang, usdc: micro, count, average, fees, refunded } = spending(payments);
  return (
    <section className="summary" aria-labelledby="spent">
      <h2 id="spent">Shop payments</h2>
      <p className="summary-total"><b>฿{baht(satang)}</b><span>{usdc(micro)} test USD</span></p>
      <dl className="rows">
        <div><dt>Payments</dt><dd>{count}</dd></div>
        <div><dt>Average</dt><dd>{average === undefined ? "None" : `฿${baht(average)}`}</dd></div>
        {/* Exact: rounding a fee of under a cent up to one would overstate it. */}
        {fees !== undefined && <div><dt>Fees</dt><dd>{formatUnits(fees, 6)} test USD</dd></div>}
        <div><dt>Refunded</dt><dd>{refunded.count ? `${refunded.count}, ${usdc(refunded.usdc)} test USD` : "None"}</dd></div>
      </dl>
      <p className="history-quiet">Test payments. No baht was sent.</p>
    </section>
  );
}
