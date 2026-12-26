// Both boards in two shapes: "wide" for desktops and projectors, "tall" for phones.
const station = (x, y, name, note, extra = {}) => ({ x, y, name, note, ...extra });
// at is where the direction chevron sits.
const edge = (from, to, seen, at, points) => ({ from, to, seen, at, points });

const QUICK_NOTES = {
  quote: ["Quote", "Price is agreed"],
  paid: ["Paid", "Contract holds the USDC"],
  processing: ["Processing", "Payout has started"],
  settled: ["Settled", "Treasury gets the USDC"],
  refunded: ["Refunded", "Payer gets it back"],
};
const BOOKING_NOTES = {
  offered: ["Offered", "Payer puts USDC in"],
  accepted: ["Accepted", "Seller says yes"],
  released: ["Released", "Seller is paid"],
  disputed: ["Disputed", "Payer reports a problem"],
  ruled: ["Ruled", "Jurors have decided"],
  refunded: ["Refunded", "Payer gets it back"],
};

function stations(notes, spots) {
  return Object.fromEntries(Object.entries(spots).map(([id, [x, y, extra]]) => [id, station(x, y, ...notes[id], extra)]));
}

const top = { where: "above" };
const bottom = { where: "below" };
const side = { where: "right" };

const WIDE = { size: [940, 336], radius: 38, coin: [30, -23], coinRadius: 19, chevron: 13 };
const TALL = { radius: 28, coin: [22, -30], coinRadius: 14, chevron: 10 };

const LAYOUTS = {
  quickPay: {
    wide: {
      ...WIDE,
      stations: stations(QUICK_NOTES, {
        quote: [115, 112, { ...top, hollow: true }],
        paid: [350, 112, top],
        processing: [605, 112, top],
        settled: [825, 112, top],
        refunded: [478, 238, { ...bottom, branch: true }],
      }),
      edges: [
        edge("quote", "paid", "pay", [235, 112], [[115, 112], [350, 112]]),
        edge("paid", "processing", "mark", [480, 112], [[350, 112], [605, 112]]),
        edge("processing", "settled", "settle", [718, 112], [[605, 112], [825, 112]]),
        edge("paid", "refunded", "refundFromPaid", [350, 188], [[350, 112], [350, 238], [478, 238]]),
        edge("processing", "refunded", "refundFromProcessing", [605, 188], [[605, 112], [605, 238], [478, 238]]),
      ],
    },
    tall: {
      ...TALL,
      size: [328, 610],
      stations: stations(QUICK_NOTES, {
        quote: [76, 46, { ...side, hollow: true }],
        paid: [76, 176, side],
        processing: [76, 306, side],
        settled: [76, 436, side],
        refunded: [76, 566, { ...side, branch: true }],
      }),
      edges: [
        edge("quote", "paid", "pay", [76, 111], [[76, 46], [76, 176]]),
        edge("paid", "processing", "mark", [76, 241], [[76, 176], [76, 306]]),
        edge("processing", "settled", "settle", [76, 371], [[76, 306], [76, 436]]),
        edge("paid", "refunded", "refundFromPaid", [13, 400], [[76, 176], [13, 176], [13, 566], [76, 566]]),
        edge("processing", "refunded", "refundFromProcessing", [37, 480], [[76, 306], [37, 306], [37, 566], [76, 566]]),
      ],
    },
  },
  booking: {
    wide: {
      ...WIDE,
      stations: stations(BOOKING_NOTES, {
        offered: [115, 112, top],
        accepted: [420, 112, top],
        released: [770, 112, top],
        disputed: [420, 238, { ...bottom, branch: true }],
        ruled: [770, 238, { ...bottom, branch: true }],
        refunded: [115, 238, { ...bottom, branch: true }],
      }),
      edges: [
        edge("offered", "accepted", "accept", [268, 112], [[115, 112], [420, 112]]),
        edge("accepted", "released", "release", [595, 112], [[420, 112], [770, 112]]),
        edge("accepted", "disputed", "dispute", [420, 175], [[420, 112], [420, 238]]),
        edge("disputed", "ruled", "rule", [595, 238], [[420, 238], [770, 238]]),
        edge("offered", "refunded", "cancel", [115, 175], [[115, 112], [115, 238]]),
      ],
    },
    tall: {
      ...TALL,
      size: [328, 740],
      stations: stations(BOOKING_NOTES, {
        offered: [76, 46, side],
        accepted: [76, 176, side],
        released: [76, 306, side],
        disputed: [76, 436, { ...side, branch: true }],
        ruled: [76, 566, { ...side, branch: true }],
        refunded: [76, 696, { ...side, branch: true }],
      }),
      edges: [
        edge("offered", "accepted", "accept", [76, 111], [[76, 46], [76, 176]]),
        edge("accepted", "released", "release", [76, 241], [[76, 176], [76, 306]]),
        edge("accepted", "disputed", "dispute", [37, 306], [[76, 176], [37, 176], [37, 436], [76, 436]]),
        edge("disputed", "ruled", "rule", [76, 501], [[76, 436], [76, 566]]),
        edge("offered", "refunded", "cancel", [13, 530], [[76, 46], [13, 46], [13, 696], [76, 696]]),
      ],
    },
  },
};

const NAME_AT = {
  above: (s) => [s.x, s.y - 74, s.x, s.y - 50, "middle"],
  below: (s) => [s.x, s.y + 65, s.x, s.y + 89, "middle"],
  right: (s) => [s.x + 40, s.y - 2, s.x + 40, s.y + 21, "start"],
};

// Points along the direction of the segment the chevron sits on.
function heading({ at: [x, y], points }) {
  for (let i = 1; i < points.length; i++) {
    const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
    if (x >= Math.min(ax, bx) && x <= Math.max(ax, bx) && y >= Math.min(ay, by) && y <= Math.max(ay, by)) {
      return (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    }
  }
  return 0;
}

function svgFor(layout, shape) {
  const [width, height] = layout.size;
  const branch = (e) => (layout.stations[e.to].branch ? " is-branch" : "");
  const size = layout.chevron;
  const lines = layout.edges
    .map((e) => `<polyline class="line${branch(e)}" data-seen="${e.seen}" points="${e.points.join(" ")}"/>`)
    .join("");
  const chevrons = layout.edges
    .map((e) => `<path class="chevron${branch(e)}" transform="translate(${e.at}) rotate(${heading(e)})" d="M${-size * 0.7} ${-size}L${size} 0L${-size * 0.7} ${size}Z"/>`)
    .join("");
  const rings = Object.entries(layout.stations)
    .map(([id, s]) => {
      const [nx, ny, tx, ty, anchor] = NAME_AT[s.where](s);
      return `<g class="station${s.hollow ? " is-hollow" : ""}${s.branch ? " is-branch" : ""}" data-station="${id}">
        <circle cx="${s.x}" cy="${s.y}" r="${layout.radius}"/>
        <text class="count" x="${s.x}" y="${s.y + layout.radius * 0.36}">${s.hollow ? "" : "–"}</text>
        <text class="name" x="${nx}" y="${ny}" text-anchor="${anchor}">${s.name}</text>
        <text class="note" x="${tx}" y="${ty}" text-anchor="${anchor}">${s.note}</text>
      </g>`;
    })
    .join("");
  return `<svg class="map map-${shape}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Flow map, loading">
    ${lines}${chevrons}${rings}
    <g class="coin" hidden><circle r="${layout.coinRadius}"/><text class="baht" y="${layout.coinRadius * 0.42}">฿</text></g>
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
  const [dx, dy] = layout.coin;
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

  // model: { counts, seen, latest: { id, station, warn } | null, summary }, or null before the first load.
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
        count.classList.toggle("is-zero", next === "0");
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
      coin.style.transform = `translate(${at.x + layout.coin[0]}px, ${at.y + layout.coin[1]}px)`;
      coin.classList.toggle("is-warn", latest.warn);
      if (from) travel(coin, layout, from, latest.station);
    }
  };
}
