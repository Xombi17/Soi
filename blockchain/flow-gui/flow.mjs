import {
  BOOKING_STATUSES,
  CHAINS,
  DISPUTE_PERIODS,
  QUICK_PAY_STATUSES,
  bahtText,
  disputeNow,
  formatUnits,
  latestSentence,
  loadBooking,
  loadQuickPay,
  usdcText,
} from "./flow-core.mjs";
import { createMap } from "./map.mjs";

const POLL_MS = 10000;
const MAX_BACKOFF_MS = 60000;
const LOADERS = { quickPay: loadQuickPay, booking: loadBooking };
const KEYS = Object.keys(LOADERS);

const $ = (selector, root = document) => root.querySelector(selector);
const state = Object.fromEntries(KEYS.map((key) => [key, { data: null, failed: false, running: null, wantFull: false, failures: 0, timer: 0 }]));
const board = (key) => $(`[data-board="${key}"]`);
const maps = Object.fromEntries(KEYS.map((key) => [key, createMap(key, $('[data-f="map"]', board(key)))]));

function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const short = (value) => (String(value).length <= 11 ? String(value) : `${String(value).slice(0, 6)}…${String(value).slice(-4)}`);
const missing = (value) => value === null || value === undefined;
const clock = (ms) => `${new Date(ms).toISOString().slice(11, 19)} UTC`;
const count = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;
const statusName = (key, status) => (key === "quickPay" ? QUICK_PAY_STATUSES : BOOKING_STATUSES)[status] ?? "Unknown";

function ago(ms) {
  const seconds = Math.max(0, Math.round((Date.now() - ms) / 1000));
  return seconds < 60 ? `${seconds} s ago` : `${Math.floor(seconds / 60)} min ago`;
}

function link(key, kind, value, text) {
  if (!value) return "–";
  return `<a href="${esc(`${CHAINS[key].explorer}/${kind}/${value}`)}" target="_blank" rel="noreferrer" title="${esc(value)}">${esc(text ?? short(value))}</a>`;
}

function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

// Untouched when nothing changed, so focus and hover survive a poll.
function setHTML(el, html) {
  if (el.lastHTML === html) return;
  const focused = el.contains(document.activeElement) ? document.activeElement.getAttribute("href") : null;
  const known = el.lastHTML === undefined ? null : new Set([...el.querySelectorAll("[data-key]")].map((node) => node.dataset.key));
  el.lastHTML = html;
  el.innerHTML = html;
  if (focused) el.querySelector(`a[href="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  if (known?.size) {
    for (const node of el.querySelectorAll("[data-key]")) if (!known.has(node.dataset.key)) node.classList.add("is-new");
  }
}

function chainStatus(key) {
  const { data, failed } = state[key];
  if (failed) return data ? { status: "stale", word: "Not updating" } : { status: "down", word: "Cannot connect" };
  if (!data) return { status: "waiting", word: "Connecting" };
  return { status: "live", word: data.backup ? "Live, backup RPC" : "Live" };
}

function renderStatus(key) {
  const { data, failed } = state[key];
  const { status, word } = chainStatus(key);
  const header = $(`[data-chain="${key}"]`);
  header.dataset.status = status;
  board(key).dataset.status = status;
  setText($('[data-f="state"]', header), word);
  $('[data-f="boardState"]', board(key)).hidden = !failed;
  $('[data-f="retry"]', board(key)).hidden = !(failed && !data);
  renderAges();
}

// Only a chain that has stopped updating shows how old its data is.
function renderAges() {
  for (const key of KEYS) {
    const { data, failed } = state[key];
    const stale = failed && data;
    setText($(`[data-chain="${key}"] [data-f="ago"]`), stale ? ago(data.fetchedAt) : "");
    if (!failed) continue;
    setText(
      $('[data-f="boardState"]', board(key)),
      stale ? `Not updating. Showing data from ${clock(data.fetchedAt)} (${ago(data.fetchedAt)})` : `Cannot reach ${CHAINS[key].chainName}`,
    );
  }
}

function mapModel(key, data) {
  const quick = key === "quickPay";
  const records = quick ? data.orders : data.bookings;
  const latest = records[0];
  const id = latest && (quick ? latest.orderId : latest.bookingId);
  const names = (quick ? QUICK_PAY_STATUSES : BOOKING_STATUSES).map((name) => name.toLowerCase());
  const counts = Object.fromEntries(names.slice(1).map((name, i) => [name, data.statusCounts[i + 1]]));
  const station = latest && latest.status > 0 ? names[latest.status] : null;
  const summary = [
    `${CHAINS[key].flow} map. ${totals(key, data)}`,
    Object.entries(counts).map(([name, n]) => `${name} ${n}`).join(", "),
    station ? `Latest record ${short(id)} is at ${station}.` : "",
  ].join(". ");
  return {
    counts,
    seen: data.transitions,
    summary,
    latest: station ? { id, station, warn: ["refunded", "disputed", "ruled"].includes(station) } : null,
  };
}

function totals(key, data) {
  const n = data.statusCounts;
  if (key === "quickPay") {
    if (!data.orders.length) return "No orders yet";
    return `${count(data.orders.length, "order")}: ${n[3]} settled, ${n[4]} refunded, ${n[1] + n[2] || "none"} in flight`;
  }
  if (!data.bookings.length) return "No bookings yet";
  const parts = BOOKING_STATUSES.map((name, i) => (i && n[i] ? `${n[i]} ${name.toLowerCase()}` : null)).filter(Boolean);
  return `${count(data.bookings.length, "booking")}: ${parts.join(", ")}`;
}

function renderLatest(key) {
  const { data, failed } = state[key];
  const record = data && (key === "quickPay" ? data.orders : data.bookings)[0];
  let body = `<p>${failed ? "Nothing to show." : "Loading."}</p>`;
  if (data && !record) body = `<p>${key === "quickPay" ? "No payments yet." : "No bookings yet."}</p>`;
  if (record) {
    const court = data.disputes?.find((dispute) => dispute.disputeId === record.disputeId)?.court ?? null;
    body = `<p>${esc(latestSentence(key, record, court))}</p>${link(key, "tx", record.history.at(-1).txHash, "See the transaction")}`;
  }
  setHTML($('[data-f="latest"]', board(key)), `<h3>Latest</h3>${body}`);
}

function renderRecords(key, target, data) {
  const quick = key === "quickPay";
  const items = quick ? data.orders : data.bookings;
  const line = (item) => {
    const amount = quick ? item.tokenAmount : item.amount;
    const usdc = missing(amount) ? "Amount unavailable" : usdcText(amount);
    const label = quick && !missing(item.thbSatang) ? `${bahtText(item.thbSatang)}, ${usdc}` : usdc;
    const steps = item.history.map((step) => link(key, "tx", step.txHash, statusName(key, step.status))).join(", ");
    return `<li class="record" data-key="${esc(quick ? item.orderId : item.bookingId)}"><b>${esc(label)}</b><span>${steps}</span></li>`;
  };
  const older = items.length - 5;
  setHTML(
    $(target),
    items.length
      ? `<ol>${items.slice(0, 5).map(line).join("")}</ol>${older > 0 ? `<p class="older">and ${older} older</p>` : ""}`
      : `<p class="empty">${quick ? "No payments yet." : "No bookings yet."}</p>`,
  );
}

function renderDisputes(data) {
  const rows = data.disputes.map((dispute) => {
    const booking = data.bookings.find((item) => item.bookingId === dispute.bookingId);
    const court = dispute.court;
    const steps = DISPUTE_PERIODS.map((name, i) => {
      const step = !court ? "unknown" : !court.ruled && i === court.period ? "now" : court.ruled || i < court.period ? "done" : "next";
      const spoken = { now: "current", done: "done", next: "not yet", unknown: "unknown" }[step];
      return `<td class="step" data-state="${step}"><span class="dot"></span><span class="sr">${spoken}</span></td>`;
    }).join("");
    const word = court ? DISPUTE_PERIODS[court.period] ?? "Unknown step" : "Step unknown";
    return `<tr data-key="${esc(dispute.disputeId)}"><th scope="row">${esc(dispute.disputeId)}</th>${steps}
      <td class="now"><span class="step-word">${word}</span>${esc(disputeNow(court, booking))}</td>
      <td class="to"><span class="links">${link("booking", "tx", dispute.txHash, "Filed")}${booking?.ruledTxHash ? link("booking", "tx", booking.ruledTxHash, "Ruled") : ""}</span></td></tr>`;
  });
  const heads = DISPUTE_PERIODS.map((name) => `<th scope="col" class="step">${name}</th>`).join("");
  setHTML(
    $("#disputes"),
    rows.length
      ? `<table class="disputes"><thead><tr><th scope="col">Dispute</th>${heads}<th scope="col">Now</th><th scope="col">Links</th></tr></thead><tbody>${rows.join("")}</tbody></table>`
      : `<p class="empty">No disputes filed yet.</p>`,
  );
}

// What to say in place of data that has not arrived.
function pending(key, what) {
  const name = CHAINS[key].chainName;
  return state[key].failed ? `Could not load ${what} from ${name}.` : `Loading ${what} from ${name}.`;
}

function configRows(key) {
  const { data } = state[key];
  if (!data) return [];
  const { config } = data;
  const want = CHAINS[key].expected;
  const address = (label, field) => ({ label, live: config[field], expected: want[field], link: true });
  const plain = (label, field, format = String) => ({
    label,
    live: missing(config[field]) ? null : format(config[field]),
    expected: format(want[field]),
  });
  if (key === "quickPay") {
    const seconds = (v) => `${v} seconds`;
    return [
      address("USDC token", "usdc"),
      address("Quote signer", "quoteSigner"),
      address("Operator", "operator"),
      address("Treasury", "treasury"),
      plain("Refund delay", "refundDelay", seconds),
      plain("Processing timeout", "processingTimeout", seconds),
    ];
  }
  const extra = config.extraData;
  const layout = (courtId, jurors, kit) => `court ${courtId}, ${jurors} jurors, kit ${kit}`;
  return [
    address("USDC token", "usdc"),
    address("Kleros core", "arbitrator"),
    plain("Court", "courtId"),
    plain("Minimum jurors", "minJurors"),
    plain("Dispute template", "templateId"),
    {
      label: "Extra data",
      live: !extra ? null : extra.bytes === 96 ? layout(extra.courtId, extra.minJurors, extra.kit) : `${extra.bytes} bytes, unexpected layout`,
      expected: layout(want.courtId, want.minJurors, want.kit),
    },
    plain("Maximum amount", "maxAmount", (v) => `${formatUnits(v, 6)} USDC`),
  ];
}

let hadProblem = false;

function renderConfig() {
  const groups = KEYS.map((key) => ({
    key,
    rows: configRows(key).map((row) => ({ ...row, ok: !missing(row.live) && String(row.live).toLowerCase() === String(row.expected).toLowerCase() })),
  }));
  const rows = groups.flatMap((group) => group.rows);
  const bad = rows.filter((row) => !row.ok).length;
  const absent = KEYS.filter((key) => !state[key].data);
  const failed = absent.filter((key) => state[key].failed);
  const matching = bad
    ? `${bad} of ${rows.length} contract settings ${bad === 1 ? "needs" : "need"} a look`
    : rows.length ? `${absent.length ? "" : "All "}${rows.length} contract settings match` : "";
  const gaps = absent.map((key) => `${CHAINS[key].chainName} settings ${state[key].failed ? "could not be loaded" : "are still loading"}`);
  const verdict = $("#verdict");
  setText(verdict, [matching, ...gaps].filter(Boolean).join(". "));
  const problem = bad > 0 || failed.length > 0;
  verdict.dataset.result = problem ? "check" : absent.length ? "waiting" : "match";
  // Opened once per problem, so it can still be closed by hand.
  if (problem && !hadProblem) $("#settings").open = true;
  hadProblem = problem;

  const columns = ["Setting", "Live value", ...(bad ? ["Expected"] : []), "Result"];
  setHTML($("#config-head"), columns.map((name) => `<th scope="col">${name}</th>`).join(""));
  setHTML(
    $("#config"),
    groups
      .map(({ key, rows: list }) => {
        const head = `<tr><th colspan="${columns.length}" scope="colgroup">${CHAINS[key].flow}, ${CHAINS[key].chainName}</th></tr>
          <tr><th scope="row">Contract</th><td colspan="${columns.length - 1}">${link(key, "address", CHAINS[key].contract)}</td></tr>`;
        if (!list.length) return `${head}<tr><td colspan="${columns.length}">${esc(pending(key, "settings"))}</td></tr>`;
        const show = (row, value) => (row.link && value ? link(key, "address", value) : esc(value ?? "No value"));
        return head + list
          .map((row) => `<tr><th scope="row">${row.label}</th><td>${show(row, row.live)}</td>${bad ? `<td>${row.ok ? '<span class="sr">Same as live</span>' : show(row, row.expected)}</td>` : ""}<td data-result="${row.ok ? "match" : "check"}">${row.ok ? "Matches" : "Check"}</td></tr>`)
          .join("");
      })
      .join(""),
  );
}

function renderFooter() {
  const hosts = KEYS.map((key) => new URL(state[key].data?.rpcUrl ?? CHAINS[key].rpcs[0]).host);
  setText($("#footer"), `Read-only. Test networks only. RPC: ${hosts.join(", ")}.`);
}

function renderChain(key) {
  const { data, failed } = state[key];
  renderStatus(key);
  renderLatest(key);
  renderConfig();
  renderFooter();
  if (!data) {
    if (!failed) return;
    const unavailable = (what) => `<p class="empty">${esc(pending(key, what))}</p>`;
    if (key === "quickPay") setHTML($("#orders"), unavailable("payments"));
    else {
      setHTML($("#bookings"), unavailable("bookings"));
      setHTML($("#disputes"), unavailable("disputes"));
    }
    return;
  }
  maps[key](mapModel(key, data));
  renderRecords(key, key === "quickPay" ? "#orders" : "#bookings", data);
  if (key === "booking") renderDisputes(data);
}

async function load(key) {
  const chain = state[key];
  clearTimeout(chain.timer);
  // A full load asked for while another load is running follows it.
  do {
    const full = chain.wantFull;
    chain.wantFull = false;
    try {
      chain.data = await LOADERS[key](CHAINS[key], chain.data, { full });
      chain.failed = false;
      chain.failures = 0;
    } catch (error) {
      console.warn(`${CHAINS[key].chainName} did not load: ${error.message}`);
      chain.failed = true;
      chain.failures++;
    }
    renderChain(key);
  } while (chain.wantFull);
}

function refresh(key, full = false) {
  const chain = state[key];
  chain.wantFull ||= full;
  chain.running ??= load(key).finally(() => {
    chain.running = null;
    schedule(key);
  });
  return chain.running;
}

function schedule(key) {
  const { failures } = state[key];
  const delay = failures ? Math.min(POLL_MS * 2 ** (failures - 1), MAX_BACKOFF_MS) : POLL_MS;
  state[key].timer = setTimeout(() => {
    // A hidden tab stops here; becoming visible starts it again.
    if (document.visibilityState === "visible") refresh(key);
  }, delay);
}

for (const key of KEYS) {
  $('[data-f="retry"]', board(key)).addEventListener("click", () => refresh(key, true));
  renderLatest(key);
}
$("#settings").addEventListener("toggle", ({ target }) => {
  setText($("summary", target), target.open ? "Hide settings" : "Show settings");
});
$("#refresh").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.textContent = "Refreshing";
  await Promise.all(KEYS.map((key) => refresh(key, true)));
  button.textContent = "Refresh";
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") KEYS.forEach((key) => refresh(key));
});
renderFooter();
KEYS.forEach((key) => refresh(key));
setInterval(renderAges, 1000);
