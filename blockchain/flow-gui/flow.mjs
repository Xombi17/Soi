import {
  BOOKING_STATUSES,
  CHAINS,
  QUICK_PAY_STATUSES,
  loadBooking,
  loadQuickPay,
} from "./flow-core.mjs";

const state = {
  quickPay: null,
  booking: null,
  errors: { quickPay: null, booking: null },
  loading: false,
};

const $ = (selector, root = document) => root.querySelector(selector);

function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function short(value, head = 6, tail = 4) {
  if (!value) return "—";
  const text = String(value);
  if (text.length <= head + tail + 1) return text;
  return `${text.slice(0, head)}…${text.slice(-tail)}`;
}

function fmtUnits(raw, decimals) {
  if (raw === null || raw === undefined) return "—";
  const value = BigInt(raw);
  const base = 10n ** BigInt(decimals);
  const whole = value / base;
  const fraction = (value % base).toString().padStart(decimals, "0");
  const trimmed = fraction.replace(/0+$/, "").padEnd(2, "0");
  return `${whole}.${trimmed}`;
}

function fmtUsdc(raw) {
  return raw === null || raw === undefined ? "—" : `${fmtUnits(raw, 6)} USDC`;
}

function fmtThb(raw) {
  return raw === null || raw === undefined ? "—" : `${fmtUnits(raw, 2)} THB`;
}

function fmtTime(ts) {
  if (ts === null || ts === undefined) return "--:--:--";
  return `${new Date(ts * 1000).toISOString().slice(11, 19)} UTC`;
}

function fmtDateTime(ts) {
  if (ts === null || ts === undefined) return "—";
  return `${new Date(ts * 1000).toISOString().replace("T", " ").slice(0, 19)} UTC`;
}

function statusName(flowKey, status) {
  const list = flowKey === "quickPay" ? QUICK_PAY_STATUSES : BOOKING_STATUSES;
  return list[status] ?? "Unknown";
}

function statusPill(flowKey, status) {
  const name = statusName(flowKey, status);
  return `<span class="pill pill-${name.toLowerCase()}">${esc(name)}</span>`;
}

function txLink(chain, txHash, text) {
  if (!txHash) return "";
  return `<a class="tx-link" href="${chain.explorer}/tx/${txHash}" target="_blank" rel="noreferrer" title="${esc(txHash)}">${esc(text || short(txHash, 8, 6))} ↗</a>`;
}

function addressLink(chain, address, text) {
  if (!address) return "—";
  return `<a class="tx-link" href="${chain.explorer}/address/${address}" target="_blank" rel="noreferrer" title="${esc(address)}">${esc(text || short(address))} ↗</a>`;
}

function eqValue(actual, expected) {
  if (actual === null || actual === undefined || expected === null || expected === undefined) return false;
  return String(actual).toLowerCase() === String(expected).toLowerCase();
}

function renderConfig(target, rows) {
  $(target).innerHTML = rows
    .map(
      (row) => `
      <div class="config-row ${row.ok ? "is-ok" : "is-warn"}" title="${esc(row.title || row.value || "")}">
        <span class="config-led" aria-hidden="true"></span>
        <span class="config-label">${esc(row.label)}</span>
        <span class="config-value">${row.html ?? esc(row.value)}</span>
        <span class="config-flag">${row.ok ? "OK" : "CHECK"}</span>
      </div>`,
    )
    .join("");
}

function paintSvg(svgSelector, nodes, reached, active, counts, edges) {
  const svg = $(svgSelector);
  if (!svg) return;
  for (const nodeName of nodes) {
    const node = svg.querySelector(`[data-node="${nodeName}"]`);
    if (!node) continue;
    node.classList.toggle("reached", Boolean(reached[nodeName]));
    node.classList.toggle("active", active === nodeName);
    const badge = node.querySelector(`[data-count="${nodeName}"]`);
    if (badge) badge.textContent = String(counts[nodeName] ?? 0);
  }
  for (const [edgeName, on] of Object.entries(edges)) {
    const edge = svg.querySelector(`[data-edge="${edgeName}"]`);
    if (edge) edge.classList.toggle("flowed", Boolean(on));
  }
}

function renderQuickPay(data) {
  const chain = data.chain;
  state.quickPay = data;
  $("#qp-block").textContent = `block #${data.blockNumber.toLocaleString("en-US")}`;
  $("#chain-quickpay").classList.remove("is-error");
  $("#chain-quickpay").classList.add("is-online");

  const reached = {
    "qp-quote": data.reached.quote,
    "qp-paid": data.reached.paid,
    "qp-processing": data.reached.processing,
    "qp-settled": data.reached.settled,
    "qp-refunded": data.reached.refunded,
  };
  const activeByStatus = { 1: "qp-paid", 2: "qp-processing", 3: "qp-settled", 4: "qp-refunded" };
  paintSvg(
    "#qp-svg",
    ["qp-quote", "qp-paid", "qp-processing", "qp-settled", "qp-refunded"],
    reached,
    activeByStatus[data.latestStatus] || null,
    {
      "qp-quote": data.orders.length,
      "qp-paid": data.statusCounts[1] || 0,
      "qp-processing": data.statusCounts[2] || 0,
      "qp-settled": data.statusCounts[3] || 0,
      "qp-refunded": data.statusCounts[4] || 0,
    },
    {
      "qp-pay": data.transitions.pay,
      "qp-mark": data.transitions.mark,
      "qp-settle": data.transitions.settle,
      "qp-refund-paid": data.transitions.refundFromPaid,
      "qp-refund-processing": data.transitions.refundFromProcessing,
    },
  );

  $("#qp-kpi-orders").textContent = data.orders.length;
  $("#qp-kpi-inflight").textContent = (data.statusCounts[1] || 0) + (data.statusCounts[2] || 0);
  $("#qp-kpi-settled").textContent = data.statusCounts[3] || 0;
  $("#qp-kpi-refunded").textContent = data.statusCounts[4] || 0;

  const config = data.config;
  const expected = chain.expected;
  renderConfig("#qp-config", [
    {
      label: "CONTRACT",
      value: short(chain.contract, 8, 6),
      title: chain.contract,
      html: addressLink(chain, chain.contract, short(chain.contract, 8, 6)),
      ok: true,
    },
    { label: "USDC", value: short(config.usdc), title: config.usdc || "", ok: eqValue(config.usdc, expected.usdc) },
    {
      label: "QUOTE SIGNER",
      value: short(config.quoteSigner),
      title: config.quoteSigner || "",
      ok: eqValue(config.quoteSigner, expected.quoteSigner),
    },
    {
      label: "OPERATOR",
      value: short(config.operator),
      title: config.operator || "",
      ok: eqValue(config.operator, expected.operator),
    },
    {
      label: "TREASURY",
      value: short(config.treasury),
      title: config.treasury || "",
      ok: eqValue(config.treasury, expected.treasury),
    },
    { label: "REFUND DELAY", value: config.refundDelay !== null ? `${config.refundDelay}s` : "—", ok: config.refundDelay === expected.refundDelay },
    {
      label: "PROCESSING TIMEOUT",
      value: config.processingTimeout !== null ? `${config.processingTimeout}s` : "—",
      ok: config.processingTimeout === expected.processingTimeout,
    },
  ]);

  const order = data.latestOrder;
  $("#qp-latest").innerHTML = order
    ? `
      <div class="latest-head">
        <div><span class="eyebrow">LATEST ORDER</span> <code title="${esc(order.orderId)}">${esc(short(order.orderId, 14, 8))}</code></div>
        ${statusPill("quickPay", order.status)}
      </div>
      <div class="detail-grid">
        <div><span>Amount</span><b>${fmtUsdc(order.tokenAmount)}</b></div>
        <div><span>THB quote</span><b>${fmtThb(order.thbSatang)}</b></div>
        <div><span>Payer</span><b title="${esc(order.payer)}">${esc(short(order.payer))}</b></div>
        <div><span>Refundable at</span><b>${fmtDateTime(order.refundableAt)}</b></div>
        <div><span>Processing at</span><b>${order.processingAt ? fmtDateTime(order.processingAt) : "—"}</b></div>
        <div><span>Last event</span><b>${esc(order.lastEvent)} · #${order.lastBlock}</b></div>
      </div>
      <div class="latest-foot">${txLink(chain, order.lastTxHash, "latest tx " + short(order.lastTxHash, 8, 6))}${
        order.transRefHash ? ` <span class="sep">/</span> transRef ${esc(short(order.transRefHash, 10, 6))}` : ""
      }</div>`
    : `<div class="empty-state">No Quick Pay payments observed yet. The blueprint will light up on the first PaymentReceived event.</div>`;

  $("#qp-records").innerHTML = data.orders.length
    ? data.orders
        .slice(0, 8)
        .map(
          (item) => `
          <div class="record-row">
            <div class="record-main"><code title="${esc(item.orderId)}">${esc(short(item.orderId, 12, 6))}</code>${statusPill("quickPay", item.status)}</div>
            <div class="record-meta"><span>${fmtUsdc(item.tokenAmount)}</span><span>#${item.lastBlock}</span>${txLink(chain, item.lastTxHash, "tx")}</div>
          </div>`,
        )
        .join("")
    : `<div class="empty-state small">No orders yet.</div>`;
}

function renderBooking(data) {
  const chain = data.chain;
  state.booking = data;
  $("#bk-block").textContent = `block #${data.blockNumber.toLocaleString("en-US")}`;
  $("#chain-booking").classList.remove("is-error");
  $("#chain-booking").classList.add("is-online");

  const reached = {
    "bk-offered": data.reached.offered,
    "bk-accepted": data.reached.accepted,
    "bk-released": data.reached.released,
    "bk-disputed": data.reached.disputed,
    "bk-ruled": data.reached.ruled,
    "bk-refunded": data.reached.refunded,
  };
  const activeByStatus = {
    1: "bk-offered",
    2: "bk-accepted",
    3: "bk-released",
    4: "bk-disputed",
    5: "bk-ruled",
    6: "bk-refunded",
  };
  paintSvg(
    "#bk-svg",
    ["bk-offered", "bk-accepted", "bk-released", "bk-disputed", "bk-ruled", "bk-refunded"],
    reached,
    activeByStatus[data.latestStatus] || null,
    {
      "bk-offered": data.statusCounts[1] || 0,
      "bk-accepted": data.statusCounts[2] || 0,
      "bk-released": data.statusCounts[3] || 0,
      "bk-disputed": data.statusCounts[4] || 0,
      "bk-ruled": data.statusCounts[5] || 0,
      "bk-refunded": data.statusCounts[6] || 0,
    },
    {
      "bk-accept": data.transitions.accept,
      "bk-release": data.transitions.release,
      "bk-cancel": data.transitions.cancel,
      "bk-dispute": data.transitions.dispute,
      "bk-rule": data.transitions.rule,
    },
  );

  $("#bk-kpi-bookings").textContent = data.bookings.length;
  $("#bk-kpi-active").textContent = (data.statusCounts[1] || 0) + (data.statusCounts[2] || 0);
  $("#bk-kpi-released").textContent = data.statusCounts[3] || 0;
  $("#bk-kpi-disputed").textContent = data.statusCounts[4] || 0;
  $("#bk-kpi-ruled").textContent = data.statusCounts[5] || 0;

  const config = data.config;
  const expected = chain.expected;
  const extra = config.extraData;
  const extraOk =
    extra &&
    extra.bytes === 96 &&
    extra.courtId === Number(expected.courtId) &&
    extra.minJurors === Number(expected.minJurors) &&
    extra.kit === 1;
  const extraText = extra
    ? extra.bytes === 96
      ? `${extra.bytes} bytes · court ${extra.courtId} · ${extra.minJurors} jurors · kit ${extra.kit}`
      : `${extra.bytes} bytes · unexpected layout`
    : "—";

  renderConfig("#bk-config", [
    {
      label: "CONTRACT",
      value: short(chain.contract, 8, 6),
      title: chain.contract,
      html: addressLink(chain, chain.contract, short(chain.contract, 8, 6)),
      ok: true,
    },
    { label: "USDC", value: short(config.usdc), title: config.usdc || "", ok: eqValue(config.usdc, expected.usdc) },
    {
      label: "KLEROS CORE",
      value: short(config.arbitrator),
      title: config.arbitrator || "",
      ok: eqValue(config.arbitrator, expected.arbitrator),
    },
    {
      label: "COURT / JURORS",
      value: `${config.courtId ?? "—"} / ${config.minJurors ?? "—"}`,
      ok: eqValue(config.courtId, expected.courtId) && eqValue(config.minJurors, expected.minJurors),
    },
    {
      label: "TEMPLATE",
      value: config.templateId !== null ? `#${config.templateId}` : "—",
      ok: eqValue(config.templateId, expected.templateId),
    },
    { label: "EXTRA DATA", value: extraText, title: extra?.raw || "", ok: Boolean(extraOk) },
    { label: "MAX AMOUNT", value: fmtUsdc(config.maxAmount), ok: eqValue(config.maxAmount, expected.maxAmount) },
  ]);

  const booking = data.latestBooking;
  $("#bk-latest").innerHTML = booking
    ? `
      <div class="latest-head">
        <div><span class="eyebrow">LATEST BOOKING</span> <code title="${esc(booking.bookingId)}">${esc(short(booking.bookingId, 14, 8))}</code></div>
        ${statusPill("booking", booking.status)}
      </div>
      <div class="detail-grid">
        <div><span>Amount</span><b>${booking.amount !== null ? fmtUsdc(booking.amount) : "—"}</b></div>
        <div><span>Seller</span><b title="${esc(booking.seller || "")}">${booking.seller ? esc(short(booking.seller)) : "—"}</b></div>
        <div><span>Payer</span><b title="${esc(booking.payer || "")}">${booking.payer ? esc(short(booking.payer)) : "—"}</b></div>
        <div><span>Dispute</span><b>${booking.disputeId !== null ? `#${booking.disputeId}` : "—"}</b></div>
        <div><span>Ruling</span><b>${
          booking.ruling !== null
            ? `${booking.ruling} · seller ${fmtUsdc(booking.sellerPaid)} / payer ${fmtUsdc(booking.payerPaid)}`
            : "—"
        }</b></div>
        <div><span>Last event</span><b>${esc(booking.lastEvent)} · #${booking.lastBlock}</b></div>
      </div>
      <div class="latest-foot">${txLink(chain, booking.lastTxHash, "latest tx " + short(booking.lastTxHash, 8, 6))}</div>`
    : `<div class="empty-state">No booking activity yet. Offer, accept, dispute and ruling will trace here.</div>`;

  $("#bk-disputes").innerHTML = data.disputes.length
    ? data.disputes
        .slice(0, 8)
        .map(
          (dispute) => `
          <a class="dispute-chip" href="${chain.explorer}/tx/${dispute.txHash}" target="_blank" rel="noreferrer" title="Dispute #${dispute.disputeId} · template ${dispute.templateId}">
            <b>#${dispute.disputeId}</b><span>template ${dispute.templateId}</span>${
              dispute.bookingId ? `<span>booking ${esc(short(dispute.bookingId, 8, 4))}</span>` : ""
            }<span class="arrow">↗</span>
          </a>`,
        )
        .join("")
    : `<span class="muted">No Court 8 dispute events observed yet.</span>`;

  $("#bk-records").innerHTML = data.bookings.length
    ? data.bookings
        .slice(0, 8)
        .map(
          (item) => `
          <div class="record-row">
            <div class="record-main"><code title="${esc(item.bookingId)}">${esc(short(item.bookingId, 12, 6))}</code>${statusPill("booking", item.status)}</div>
            <div class="record-meta"><span>${item.amount !== null ? fmtUsdc(item.amount) : "—"}</span><span>#${item.lastBlock}</span>${txLink(chain, item.lastTxHash, "tx")}</div>
          </div>`,
        )
        .join("")
    : `<div class="empty-state small">No bookings yet.</div>`;
}

function eventDetail(event) {
  switch (event.type) {
    case "payment":
      return `${short(event.payer)} paid ${fmtUsdc(event.tokenAmount)} · quoted ${fmtThb(event.thbSatang)}`;
    case "processing":
      return `order ${short(event.orderId, 10, 6)}`;
    case "settled":
      return `${fmtUsdc(event.tokenAmount)} → treasury ${short(event.treasury)}`;
    case "refunded":
      return `${fmtUsdc(event.tokenAmount)} → payer`;
    case "status":
      return `booking ${short(event.bookingId, 10, 6)} → ${BOOKING_STATUSES[event.status] ?? event.status}`;
    case "ruled":
      return `booking ${short(event.bookingId, 10, 6)} · ruling ${event.ruling} · seller ${fmtUsdc(event.sellerPaid)} / payer ${fmtUsdc(event.payerPaid)}`;
    case "dispute":
      return `dispute #${event.disputeId} · template ${event.templateId}${
        event.bookingId ? ` · booking ${short(event.bookingId, 8, 4)}` : ""
      }`;
    default:
      return "";
  }
}

function renderTrace() {
  const events = [
    ...(state.quickPay?.events || []),
    ...(state.booking?.events || []),
  ]
    .sort((a, b) => {
      const ta = a.timestamp ?? 0;
      const tb = b.timestamp ?? 0;
      if (tb !== ta) return tb - ta;
      return b.positionKey - a.positionKey;
    })
    .slice(0, 28);

  $("#trace-count").textContent = events.length
    ? `${events.length} most recent event${events.length === 1 ? "" : "s"}`
    : "";

  $("#trace-list").innerHTML = events.length
    ? events
        .map((event) => {
          const chain = CHAINS[event.flowKey];
          return `
            <div class="trace-row">
              <div class="trace-time"><b>${fmtTime(event.timestamp)}</b><span>${esc(event.chain)} · #${event.blockNumber}</span></div>
              <div class="trace-flow"><span class="flow-chip ${event.flowKey === "quickPay" ? "qp" : "bk"}">${
                event.flowKey === "quickPay" ? "QUICK PAY" : "BOOKING"
              }</span></div>
              <div class="trace-event"><b>${esc(event.label)}</b><span>${esc(eventDetail(event))}</span></div>
              <div class="trace-tx">${txLink(chain, event.txHash, short(event.txHash, 10, 6))}</div>
            </div>`;
        })
        .join("")
    : `<div class="empty-state small">Loading live events…</div>`;
}

function renderErrors() {
  const messages = [];
  for (const key of ["quickPay", "booking"]) {
    if (state.errors[key]) {
      messages.push(`${CHAINS[key].chainName}: ${state.errors[key]}`);
      const pill = $(`#chain-${key === "quickPay" ? "quickpay" : "booking"}`);
      pill.classList.remove("is-online");
      pill.classList.add("is-error");
    }
  }
  const banner = $("#error-banner");
  banner.hidden = messages.length === 0;
  banner.textContent = messages.join(" · ");
}

function renderAll() {
  if (state.booking) renderBooking(state.booking);
  if (state.quickPay) renderQuickPay(state.quickPay);
  renderTrace();
  renderErrors();
}

async function refresh() {
  if (state.loading) return;
  state.loading = true;
  const button = $("#refresh-btn");
  button.disabled = true;
  button.textContent = "↻ Syncing…";
  const results = await Promise.allSettled([loadQuickPay(), loadBooking()]);
  if (results[0].status === "fulfilled") {
    state.errors.quickPay = null;
    state.quickPay = results[0].value;
  } else {
    state.errors.quickPay = results[0].reason?.message || String(results[0].reason);
  }
  if (results[1].status === "fulfilled") {
    state.errors.booking = null;
    state.booking = results[1].value;
  } else {
    state.errors.booking = results[1].reason?.message || String(results[1].reason);
  }
  renderAll();
  const now = new Date();
  $("#updated").textContent = `SYNC ${now.toTimeString().slice(0, 8)} · AUTO 10s`;
  button.disabled = false;
  button.textContent = "↻ Refresh";
  state.loading = false;
}

$("#refresh-btn").addEventListener("click", refresh);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") refresh();
});
renderTrace();
refresh();
setInterval(() => {
  if (document.visibilityState === "visible") refresh();
}, 10000);

export { refresh };
