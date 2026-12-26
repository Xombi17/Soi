// Both boards in two shapes: "wide" for desktops and projectors, "tall" for phones.
const RADIUS = 30;
const CHAR = 9.6;
const COIN = [22, -22];
export const tagWidth = (text) => Math.round(text.length * CHAR + 12);

const station = (x, y, name, note, extra = {}) => ({ x, y, name, note, ...extra });
const edge = (from, to, seen, label, at, points, rotate = false) => ({ from, to, seen, label, at, points, rotate });

const QUICK_NOTES = {
  quote: ["Quote", "Price signed off-chain"],
  paid: ["Paid", "USDC held in contract"],
  processing: ["Processing", "Payout in progress"],
  settled: ["Settled", "USDC goes to treasury"],
  refunded: ["Refunded", "USDC back to payer"],
};
const BOOKING_NOTES = {
  offered: ["Offered", "Payer's USDC is locked"],
  accepted: ["Accepted", "Seller took the booking"],
  released: ["Released", "Seller gets the USDC"],
  disputed: ["Disputed", "Kleros jurors decide"],
  ruled: ["Ruled", "USDC paid as ruled"],
  refunded: ["Refunded", "Not accepted in time"],
};

function stations(notes, spots) {
  return Object.fromEntries(Object.entries(spots).map(([id, [x, y, extra]]) => [id, station(x, y, ...notes[id], extra)]));
}

// tag is the centre of the record id, relative to its station, placed where no line, label or name runs.
const top = { where: "above", tag: [92, 38] };
const topEnd = { where: "above", tag: [0, 52] };
const bottom = { where: "below", tag: [92, -38] };
const bottomEnd = { where: "below", tag: [0, -52] };
const side = { where: "right", tag: [89, -42] };

export const LAYOUTS = {
  quickPay: {
    wide: {
      size: [940, 305],
      stations: stations(QUICK_NOTES, {
        quote: [110, 110, { ...top, hollow: true }],
        paid: [330, 110, top],
        processing: [600, 110, top],
        settled: [850, 110, topEnd],
        refunded: [465, 222, { ...bottomEnd, branch: true }],
      }),
      edges: [
        edge("quote", "paid", "pay", "pay", [220, 110], [[110, 110], [330, 110]]),
        edge("paid", "processing", "mark", "markProcessing", [465, 110], [[330, 110], [600, 110]]),
        edge("processing", "settled", "settle", "recordSettlement", [725, 110], [[600, 110], [850, 110]]),
        edge("paid", "refunded", "refundFromPaid", "refund", [330, 166], [[330, 110], [330, 222], [465, 222]]),
        edge("processing", "refunded", "refundFromProcessing", "refund", [600, 166], [[600, 110], [600, 222], [465, 222]]),
      ],
    },
    tall: {
      size: [320, 720],
      stations: stations(QUICK_NOTES, {
        quote: [88, 60, { ...side, hollow: true }],
        paid: [88, 216, side],
        processing: [88, 372, side],
        settled: [88, 528, side],
        refunded: [88, 678, { ...side, branch: true }],
      }),
      edges: [
        edge("quote", "paid", "pay", "pay", [112, 124], [[88, 60], [88, 216]]),
        edge("paid", "processing", "mark", "markProcessing", [177, 280], [[88, 216], [88, 372]]),
        edge("processing", "settled", "settle", "recordSettlement", [187, 436], [[88, 372], [88, 528]]),
        edge("paid", "refunded", "refundFromPaid", "refund", [16, 520], [[88, 216], [16, 216], [16, 678], [88, 678]], true),
        edge("processing", "refunded", "refundFromProcessing", "refund", [44, 520], [[88, 372], [44, 372], [44, 678], [88, 678]], true),
      ],
    },
  },
  booking: {
    wide: {
      size: [940, 305],
      stations: stations(BOOKING_NOTES, {
        offered: [130, 110, top],
        accepted: [420, 110, top],
        released: [750, 110, topEnd],
        disputed: [420, 222, { ...bottom, branch: true }],
        ruled: [750, 222, { ...bottomEnd, branch: true }],
        refunded: [130, 222, { ...bottom, branch: true }],
      }),
      edges: [
        edge("offered", "accepted", "accept", "accept", [275, 110], [[130, 110], [420, 110]]),
        edge("accepted", "released", "release", "release", [585, 110], [[420, 110], [750, 110]]),
        edge("accepted", "disputed", "dispute", "dispute", [420, 166], [[420, 110], [420, 222]]),
        edge("disputed", "ruled", "rule", "rule", [585, 222], [[420, 222], [750, 222]]),
        edge("offered", "refunded", "cancel", "cancel", [130, 166], [[130, 110], [130, 222]]),
      ],
    },
    tall: {
      size: [320, 880],
      stations: stations(BOOKING_NOTES, {
        offered: [88, 60, side],
        accepted: [88, 216, side],
        released: [88, 372, side],
        disputed: [88, 528, { ...side, branch: true }],
        ruled: [88, 684, { ...side, branch: true }],
        refunded: [88, 840, { ...side, branch: true }],
      }),
      edges: [
        edge("offered", "accepted", "accept", "accept", [134, 124], [[88, 60], [88, 216]]),
        edge("accepted", "released", "release", "release", [139, 280], [[88, 216], [88, 372]]),
        edge("accepted", "disputed", "dispute", "dispute", [44, 372], [[88, 216], [44, 216], [44, 528], [88, 528]], true),
        edge("disputed", "ruled", "rule", "rule", [124, 592], [[88, 528], [88, 684]]),
        edge("offered", "refunded", "cancel", "cancel", [16, 700], [[88, 60], [16, 60], [16, 840], [88, 840]], true),
      ],
    },
  },
};

const NAME_AT = {
  above: (s) => [s.x, s.y - 76, s.x, s.y - 54, "middle"],
  below: (s) => [s.x, s.y + 54, s.x, s.y + 75, "middle"],
  right: (s) => [s.x + 44, s.y - 3, s.x + 44, s.y + 19, "start"],
};
export const nameAt = (s) => NAME_AT[s.where](s);

function svgFor(layout, shape) {
  const [width, height] = layout.size;
  const branch = (e) => (layout.stations[e.to].branch ? " is-branch" : "");
  const lines = layout.edges
    .map((e) => `<polyline class="line${branch(e)}" data-seen="${e.seen}" points="${e.points.join(" ")}"/>`)
    .join("");
  const labels = layout.edges
    .map((e) => {
      const w = Math.round(e.label.length * CHAR + 10);
      return `<g class="label" transform="translate(${e.at})${e.rotate ? " rotate(-90)" : ""}"><rect x="${-w / 2}" y="-12" width="${w}" height="24"/><text y="5">${e.label}</text></g>`;
    })
    .join("");
  const rings = Object.entries(layout.stations)
    .map(([id, s]) => {
      const [nx, ny, tx, ty, anchor] = NAME_AT[s.where](s);
      return `<g class="station${s.hollow ? " is-hollow" : ""}${s.branch ? " is-branch" : ""}" data-station="${id}">
        <circle cx="${s.x}" cy="${s.y}" r="${RADIUS}"/>
        <text class="count" x="${s.x}" y="${s.y + 11}">${s.hollow ? "" : "–"}</text>
        <text class="name" x="${nx}" y="${ny}" text-anchor="${anchor}">${s.name}</text>
        <text class="note" x="${tx}" y="${ty}" text-anchor="${anchor}">${s.note.replaceAll("'", "&#39;")}</text>
      </g>`;
    })
    .join("");
  return `<svg class="map map-${shape}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Flow map, loading">
    ${lines}${labels}${rings}
    <g class="coin" hidden><circle r="16"/><text class="baht" y="7">฿</text><g class="tag"><rect y="-12" height="24"/><text y="5"></text></g></g>
  </svg>`;
}

// Shortest run of lines between two stations, so the coin never leaves the track.
function route(layout, from, to) {
  const queue = [[from, [[layout.stations[from].x, layout.stations[from].y]]]];
  const visited = new Set([from]);
  while (queue.length) {
    const [at, points] = queue.shift();
    if (at === to) return points;
    for (const e of layout.edges) {
      const next = e.from === at ? e.to : e.to === at ? e.from : null;
      if (!next || visited.has(next)) continue;
      visited.add(next);
      const run = e.from === at ? e.points : [...e.points].reverse();
      queue.push([next, [...points, ...run.slice(1)]]);
    }
  }
  return null;
}

function travel(coin, layout, from, to) {
  const points = route(layout, from, to);
  if (!points || points.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const [dx, dy] = COIN;
  const lengths = points.slice(1).map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]));
  const total = lengths.reduce((a, b) => a + b, 0);
  let run = 0;
  const frames = points.map(([x, y], i) => {
    if (i) run += lengths[i - 1];
    return { transform: `translate(${x + dx}px, ${y + dy}px)`, offset: Math.min(run / total, 1) };
  });
  coin.animate(frames, { duration: 900, easing: "cubic-bezier(.6, 0, .3, 1)" });
}

export function createMap(key, container) {
  const layouts = LAYOUTS[key];
  container.innerHTML = svgFor(layouts.wide, "wide") + svgFor(layouts.tall, "tall");
  let shown = null;

  // model: { counts, seen, latest: { id, station, tag, warn } | null, summary }, or null before the first load.
  return function paint(model) {
    if (!model) return;
    const { latest } = model;
    const from = shown && latest && (shown.id !== latest.id || shown.station !== latest.station)
      ? shown.id === latest.id ? shown.station : Object.keys(layouts.wide.stations)[0]
      : null;
    shown = latest;

    for (const [shape, layout] of Object.entries(layouts)) {
      const svg = container.querySelector(`.map-${shape}`);
      svg.setAttribute("aria-label", model.summary);
      for (const line of svg.querySelectorAll("[data-seen]")) line.classList.toggle("is-seen", Boolean(model.seen[line.dataset.seen]));
      for (const group of svg.querySelectorAll("[data-station]")) {
        const id = group.dataset.station;
        group.classList.toggle("is-latest", latest?.station === id);
        const count = group.querySelector(".count");
        const next = layout.stations[id].hollow ? "" : String(model.counts[id] ?? 0);
        if (count.textContent === next) continue;
        const changed = count.textContent !== "–";
        count.textContent = next;
        if (changed && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
          count.animate([{ transform: "translateY(12px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 360, easing: "ease-out" });
        }
      }

      const coin = svg.querySelector(".coin");
      const at = latest && layout.stations[latest.station];
      coin.toggleAttribute("hidden", !at);
      if (!at) continue;
      coin.style.transform = `translate(${at.x + COIN[0]}px, ${at.y + COIN[1]}px)`;
      coin.classList.toggle("is-warn", latest.warn);
      const tag = coin.querySelector(".tag");
      const width = tagWidth(latest.tag);
      const [cx, cy] = [at.tag[0] - COIN[0], at.tag[1] - COIN[1]];
      tag.setAttribute("transform", `translate(${cx} ${cy})`);
      tag.querySelector("rect").setAttribute("x", -width / 2);
      tag.querySelector("rect").setAttribute("width", width);
      const text = tag.querySelector("text");
      text.textContent = latest.tag;
      if (from) travel(coin, layout, from, latest.station);
    }
  };
}
