import {
  BOOKING_STATUSES,
  CHAINS,
  DISPUTE_PERIODS,
  QUICK_PAY_STATUSES,
  disputeStory,
  formatUnits,
  loadBooking,
  loadQuickPay,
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

const short = (value, head = 6, tail = 4) =>
  !value ? "–" : String(value).length <= head + tail + 1 ? String(value) : `${String(value).slice(0, head)}…${String(value).slice(-tail)}`;
const missing = (value) => value === null || value === undefined;
const usdc = (raw) => (missing(raw) ? "–" : `${formatUnits(raw, 6)} USDC`);
const thb = (raw) => (missing(raw) ? "–" : `${formatUnits(raw, 2)} THB`);
const clock = (ms) => `${new Date(ms).toISOString().slice(11, 19)} UTC`;
const dateTime = (seconds) => (seconds ? `${new Date(seconds * 1000).toISOString().replace("T", " ").slice(0, 19)} UTC` : "Time unavailable");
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
  const name = CHAINS[key].chainName;
  // The header gets the short word so it stays one row; the board has room for the sentence.
  if (failed) {
    return data
      ? { status: "stale", short: "Not updating", long: `Not updating. Showing data from ${clock(data.fetchedAt)}` }
      : { status: "down", short: "Cannot connect", long: `Cannot reach ${name}` };
  }
  const word = !data ? "Connecting" : data.backup ? "Live, backup RPC" : "Live";
  return { status: data ? "live" : "waiting", short: word, long: word };
}

function renderStatus(key) {
  const { data, failed } = state[key];
  const { status, short: word } = chainStatus(key);
  const header = $(`[data-chain="${key}"]`);
  header.dataset.status = status;
  board(key).dataset.status = status;
  setText($('[data-f="state"]', header), word);
  setText($('[data-f="block"]', header), data ? `block ${data.blockNumber.toLocaleString("en-US")}` : "block –");
  $('[data-f="retry"]', board(key)).hidden = !(failed && !data);
  renderAges();
}

function renderAges() {
  for (const key of KEYS) {
    const { data, failed } = state[key];
    setText($(`[data-chain="${key}"] [data-f="ago"]`), !data ? "" : failed ? ago(data.fetchedAt) : `updated ${ago(data.fetchedAt)}`);
    const { long } = chainStatus(key);
    setText($('[data-f="boardState"]', board(key)), data && failed ? `${long} (${ago(data.fetchedAt)})` : long);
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
    latest: station ? { id, station, tag: id.slice(0, 8), warn: ["refunded", "disputed", "ruled"].includes(station) } : null,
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

function stops(key, record) {
  return `<ol class="stops">${record.history
    .map((step) => `<li>${link(key, "tx", step.txHash, statusName(key, step.status))}</li>`)
    .join("")}</ol>`;
}

function fact(label, html) {
  return `<div><dt>${label}</dt><dd>${html}</dd></div>`;
}

function record(key, item, first) {
  const quick = key === "quickPay";
  const id = quick ? item.orderId : item.bookingId;
  const amount = quick ? item.tokenAmount : item.amount;
  const noun = quick ? "Order" : "Booking";
  const head = `<div class="record-head"><h3>${noun} <span class="mono" title="${esc(id)}">${esc(short(id))}</span></h3><span>${esc(statusName(key, item.status))}</span>${
    first ? "" : `<strong>${usdc(amount)}</strong>`
  }</div>`;
  if (!first) return `<li class="record" data-key="${esc(id)}">${head}${stops(key, item)}</li>`;

  const history = (status) => item.history.find((step) => step.status === status);
  const facts = quick
    ? [
        fact("Baht quote", thb(item.thbSatang)),
        fact("Payer", link(key, "address", item.payer)),
        fact("Paid", dateTime(history(1)?.timestamp)),
        fact("Refundable from", dateTime(item.refundableAt)),
        item.transRefHash ? fact("Payout reference hash", `<span class="mono">${esc(short(item.transRefHash, 10, 6))}</span>`) : "",
      ]
    : [
        fact("Payer", link(key, "address", item.payer)),
        fact("Seller", link(key, "address", item.seller)),
        fact("Offered", dateTime(history(1)?.timestamp)),
        fact("Service time", dateTime(item.serviceTime)),
        fact("Accept by", dateTime(item.acceptDeadline)),
        missing(item.disputeId) ? "" : fact("Dispute", `#${esc(item.disputeId)}`),
        missing(item.sellerPaid) ? "" : fact("Paid out", `Seller ${usdc(item.sellerPaid)}, payer ${usdc(item.payerPaid)}`),
      ];
  return `<li class="record is-first" data-key="${esc(id)}">${head}<p class="amount">${usdc(amount)}</p><dl class="facts">${facts.join("")}</dl>${stops(key, item)}</li>`;
}

function renderRecords(key, target, data) {
  const items = key === "quickPay" ? data.orders : data.bookings;
  setHTML(
    $(target),
    items.length
      ? `<ol>${items.slice(0, 8).map((item, i) => record(key, item, i === 0)).join("")}</ol>`
      : `<p class="empty">${key === "quickPay" ? "No orders yet." : "No bookings yet."}</p>`,
  );
}

function renderDisputes(data) {
  const { courtId, minJurors } = data.config;
  setText($("#disputes-title"), missing(courtId) ? "Kleros court disputes" : `Kleros court ${courtId} disputes`);
  setText($("#disputes-note"), missing(minJurors) ? "" : `Each dispute is decided by at least ${minJurors} jurors.`);
  const rows = [...data.disputes]
    .sort((a, b) => b.disputeId - a.disputeId)
    .map((dispute) => {
      const booking = data.bookings.find((item) => item.bookingId === dispute.bookingId);
      const court = dispute.court;
      const steps = court
        ? `<ol class="steps">${DISPUTE_PERIODS.map((name, i) => {
            const now = !court.ruled && i === court.period;
            const done = court.ruled || i < court.period;
            return `<li data-state="${now ? "now" : done ? "done" : "next"}"${now ? ' aria-current="step"' : ""}>${name}<span class="sr">${now ? ", current" : done ? ", done" : ""}</span></li>`;
          }).join("")}</ol>`
        : `<p>Court status unavailable</p>`;
      return `<article class="dispute" data-key="${esc(dispute.disputeId)}">
        <div class="dispute-id"><h3><b>${esc(dispute.disputeId)}</b><span class="sr">dispute number</span></h3><p>Booking <span class="mono" title="${esc(dispute.bookingId)}">${esc(short(dispute.bookingId))}</span></p></div>
        ${steps}
        <p class="dispute-story">${court || booking?.status === 5 ? esc(disputeStory(court, booking)) : ""}</p>
        <p class="links">${link("booking", "tx", dispute.txHash, "Filed tx")}${booking?.ruledTxHash ? link("booking", "tx", booking.ruledTxHash, "Ruled tx") : ""}</p>
      </article>`;
    });
  setHTML($("#disputes"), rows.join("") || `<p class="empty">No disputes filed yet.</p>`);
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
    plain("Maximum amount", "maxAmount", usdc),
  ];
}

function renderConfig() {
  const groups = KEYS.map((key) => ({
    key,
    rows: configRows(key).map((row) => ({ ...row, ok: !missing(row.live) && String(row.live).toLowerCase() === String(row.expected).toLowerCase() })),
  }));
  const rows = groups.flatMap((group) => group.rows);
  const bad = rows.filter((row) => !row.ok).length;
  const absent = KEYS.filter((key) => !state[key].data);
  const gaps = absent.map((key) => `${CHAINS[key].chainName} ${state[key].failed ? "could not be loaded" : "is still loading"}`).join(", ");
  const verdict = bad
    ? `${bad} of ${rows.length} settings ${bad === 1 ? "needs" : "need"} a look`
    : absent.length
      ? rows.length ? `${rows.length} loaded settings match` : "Contract settings"
      : `All ${rows.length} settings match`;
  setText($("#config-title"), gaps ? `${verdict}. ${gaps}` : verdict);

  const columns = ["Setting", "Live value", ...(bad ? ["Expected"] : []), "Result"];
  setHTML($("#config-head"), columns.map((name) => `<th scope="col">${name}</th>`).join(""));

  setHTML(
    $("#config"),
    groups
      .map(({ key, rows: list }) => {
        const head = `<tr><th colspan="${columns.length}" scope="colgroup">${CHAINS[key].flow}, ${CHAINS[key].chainName}</th></tr>`;
        if (!list.length) return `${head}<tr><td colspan="${columns.length}">${esc(pending(key, "settings"))}</td></tr>`;
        const show = (row, value) => (row.link && value ? link(key, "address", value) : esc(value ?? "No value"));
        return head + list
          .map((row) => `<tr><th scope="row">${row.label}</th><td>${show(row, row.live)}</td>${bad ? `<td>${row.ok ? '<span class="sr">Same as live</span>' : show(row, row.expected)}</td>` : ""}<td data-result="${row.ok ? "match" : "check"}">${row.ok ? "Matches" : "Check"}</td></tr>`)
          .join("");
      })
      .join(""),
  );
}

function sentence(event) {
  const order = `Order ${short(event.orderId)}`;
  const booking = `Booking ${short(event.bookingId)}`;
  switch (event.type) {
    case "payment":
      return `${short(event.payer)} paid ${usdc(event.tokenAmount)} for a ${thb(event.thbSatang)} quote`;
    case "processing":
      return `${order} started processing`;
    case "settled":
      return `${order} settled, ${usdc(event.tokenAmount)} sent to the treasury`;
    case "refunded":
      return `${order} refunded, ${usdc(event.tokenAmount)} back to the payer`;
    case "status":
      return `${booking} is now ${statusName("booking", event.status).toLowerCase()}`;
    case "ruled":
      return `${booking} ruled: seller ${usdc(event.sellerPaid)}, payer ${usdc(event.payerPaid)}`;
    case "dispute":
      return `Dispute ${event.disputeId} filed${event.bookingId ? ` for booking ${short(event.bookingId)}` : ""}`;
    default:
      return "Contract event";
  }
}

function renderTimeline() {
  const events = KEYS.flatMap((key) => state[key].data?.events ?? [])
    .sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0) || b.positionKey - a.positionKey)
    .slice(0, 30);
  const gaps = KEYS.filter((key) => !state[key].data)
    .map((key) => `<p class="empty">${esc(pending(key, "events"))}</p>`)
    .join("");
  setHTML(
    $("#timeline"),
    gaps + (events.length
      ? `<ol>${events
          .map((event) => `<li class="event" data-key="${esc(`${event.txHash}-${event.logIndex}`)}">
            <time>${dateTime(event.timestamp)}</time><span>${esc(event.chain)}</span><p>${esc(sentence(event))}</p>${link(event.flowKey, "tx", event.txHash, "View tx")}</li>`)
          .join("")}</ol>`
      : gaps ? "" : `<p class="empty">No events yet.</p>`),
  );
}

function renderFooter() {
  const rpcs = KEYS.map((key) => `${CHAINS[key].chainName} from ${new URL(state[key].data?.rpcUrl ?? CHAINS[key].rpcs[0]).host}`);
  setText($("#footer"), `Reads contract settings and events directly, with no backend or wallet: ${rpcs.join(", ")}.`);
}

function renderChain(key) {
  const { data } = state[key];
  renderStatus(key);
  renderConfig();
  renderFooter();
  if (!data) {
    if (state[key].failed) {
      const unavailable = (what) => `<p class="empty">${esc(pending(key, what))}</p>`;
      setText($('[data-f="totals"]', board(key)), "Counts unavailable");
      if (key === "quickPay") setHTML($("#orders"), unavailable("orders"));
      else {
        setHTML($("#bookings"), unavailable("bookings"));
        setHTML($("#disputes"), unavailable("disputes"));
      }
      renderTimeline();
    }
    return;
  }
  maps[key](mapModel(key, data));
  setText($('[data-f="totals"]', board(key)), totals(key, data));
  renderRecords(key, key === "quickPay" ? "#orders" : "#bookings", data);
  if (key === "booking") renderDisputes(data);
  renderTimeline();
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
  const contract = $('[data-f="contract"]', board(key));
  contract.href = `${CHAINS[key].explorer}/address/${CHAINS[key].contract}`;
  contract.textContent = `Contract ${short(CHAINS[key].contract)}`;
  $('[data-f="retry"]', board(key)).addEventListener("click", () => refresh(key, true));
}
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
