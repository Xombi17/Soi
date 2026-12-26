import type { FlowId } from "@/lib/flow/types";
import type { ArrowId, Leg, Spot } from "@/lib/flow/view";

export type Point = [number, number];
type Label = { at: Point; lines: string[]; anchor?: "start" | "middle" | "end"; turn?: boolean };
/** `art` is the picture's left, top and size. Texts hang from their point, centred unless `side` says otherwise. */
export type Box = { rect: [number, number, number, number]; art: [number, number, number]; title: Point; line: Point; amount?: Point; side?: boolean };
export type Chart = { w: number; h: number; frame: [number, number, number, number]; heading: Point; boxes: Partial<Record<Spot, Box>>; arrows: Partial<Record<ArrowId, { points: Point[]; label?: Label }>> };

const WIDE = 1232;

/** The least and most height the wide chart is drawn for; its width is always 1232. */
export const HEIGHTS: Record<FlowId, [number, number]> = { pay: [470, 540], book: [470, 560] };

/** Left to right on a wide screen: people outside, the app in one frame between them. Extra height goes to the boxes and pictures. */
function wide(flow: FlowId, h: number): Chart {
  const top = 50;
  const person = (x: number, y: number): Box => ({ rect: [x - 69, y - 74, 138, 208], art: [x - 64, y - 64, 128], title: [x, y + 92], line: [x, y + 118] });
  if (flow === "pay") {
    const lane = h - 24, bottom = lane - 54;
    const safe = Math.min(200, bottom - top - 170), y = top + 56 + safe / 2, amount = y + safe / 2 + 56;
    const box = (x: number, w: number, size: number): Box => ({ rect: [x, top, w, bottom - top], art: [x + w / 2 - size / 2, y - size / 2, size], title: [x + w / 2, top + 36], line: [x + w / 2, bottom - 48] });
    return {
      w: WIDE, h, frame: [215, 6, 755, bottom + 8], heading: [235, 38],
      boxes: {
        traveller: person(96, y), price: box(235, 150, Math.min(safe, 128)),
        safe: { ...box(470, 240, safe), amount: [590, amount], line: [590, amount + 34] },
        payout: box(785, 165, Math.min(safe, 140)), seller: person(1140, y),
      },
      arrows: {
        ask: { points: [[166, y], [235, y]], label: { at: [191, y - 18], lines: ["USDC"] } },
        lock: { points: [[385, y], [470, y]], label: { at: [427, y - 18], lines: ["USDC"] } },
        release: { points: [[710, y], [785, y]], label: { at: [747, y - 40], lines: ["then", "USDC"] } },
        baht: { points: [[950, y], [1074, y]], label: { at: [1023, y - 66], lines: ["baht", "payout", "record"] } },
        back: { points: [[590, bottom], [590, lane], [96, lane], [96, y + 138]], label: { at: [344, lane - 14], lines: ["Payout fails: money back"] } },
      },
    };
  }
  // The jurors sit well below the frame, so both of their arrows have room for a label and a coin.
  const low = h - 100, held = low - 100, lane = held + 48;
  const safe = Math.min(150, held - top - 128), y = top + 44 + safe / 2, amount = y + safe / 2 + 44;
  const booking = Math.min(safe, 120);
  return {
    w: WIDE, h, frame: [215, 6, 715, held + 10], heading: [235, 36],
    boxes: {
      traveller: person(96, y),
      price: { rect: [235, top, 155, held - top], art: [312 - booking / 2, y - booking / 2, booking], title: [312, top + 30], line: [312, held - 38] },
      safe: { rect: [450, top, 390, held - top], art: [645 - safe / 2, y - safe / 2, safe], title: [645, top + 30], amount: [645, amount], line: [645, amount + 30] },
      seller: person(1140, y),
      jurors: { rect: [680, low - 2, 370, 100], art: [700, low - 2, 100], title: [815, low + 42], line: [815, low + 70], side: true },
    },
    arrows: {
      ask: { points: [[166, y], [235, y]], label: { at: [191, y - 18], lines: ["USDC"] } },
      lock: { points: [[390, y], [450, y]], label: { at: [420, y - 18], lines: ["USDC"] } },
      pay: { points: [[840, y], [1074, y]], label: { at: [1003, y - 18], lines: ["Host is paid"] } },
      problem: { points: [[700, held], [700, low]], label: { at: [630, held + 46], lines: ["Problem?", "Court decides"], anchor: "end" } },
      answer: { points: [[800, low], [800, held]], label: { at: [868, held + 56], lines: ["Their answer"], anchor: "start" } },
      back: { points: [[475, held], [475, lane], [96, lane], [96, y + 138]], label: { at: [286, lane - 14], lines: ["Money back"] } },
    },
  };
}

/** The same chart top to bottom, the way back running down the side. */
function tall(flow: FlowId): Chart {
  const person = (x: number, y: number): Box => ({ rect: [x - 70, y - 4, 140, 148], art: [x - 45, y, 90], title: [x, y + 112], line: [x, y + 134] });
  const row = (y: number, h: number): Box => ({ rect: [52, y, 248, h], art: [56, y + h / 2 - 32, 64], title: [124, y + 38], line: [124, y + 70], side: true });
  const down = (x: number, a: number, b: number): Point[] => [[x, a], [x, b]];
  const back = (y: number) => ({ points: [[52, y], [24, y], [24, 53], [124, 53]] as Point[], label: { at: [14, 290] as Point, lines: [flow === "pay" ? "Payout fails: money back" : "Money back"], turn: true } });
  const boxes = { traveller: person(172, 8), price: row(216, 140), safe: { ...row(412, 180), amount: [124, 492] as Point, line: [124, 532] as Point } };
  const top = {
    ask: { points: down(172, 156, 216), label: { at: [196, 188] as Point, lines: ["USDC"], anchor: "start" as const } },
    lock: { points: down(172, 356, 412), label: { at: [196, 384] as Point, lines: ["USDC"], anchor: "start" as const } },
    back: back(502),
  };
  if (flow === "pay") {
    return {
      w: 320, h: 1022, frame: [40, 172, 272, 630], heading: [52, 204],
      boxes: { ...boxes, payout: row(648, 140), seller: person(172, 872) },
      arrows: {
        ...top,
        release: { points: down(172, 592, 648), label: { at: [196, 614], lines: ["then", "USDC"], anchor: "start" } },
        baht: { points: down(172, 788, 868), label: { at: [198, 820], lines: ["baht", "payout record"], anchor: "start" } },
      },
    };
  }
  return {
    w: 320, h: 908, frame: [40, 172, 272, 436], heading: [52, 204],
    boxes: { ...boxes, seller: person(84, 734), jurors: person(236, 734) },
    arrows: {
      ...top,
      pay: { points: down(84, 592, 730), label: { at: [106, 630], lines: ["Host is", "paid"], anchor: "start" } },
      problem: { points: down(228, 592, 730), label: { at: [206, 684], lines: ["Problem?", "Court decides"], anchor: "end" } },
      answer: { points: down(280, 730, 592) },
    },
  };
}

export const chart = (flow: FlowId, phone: boolean, h: number) => (phone ? tall(flow) : wide(flow, h));
export const WIDTH = WIDE;

const length = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const toward = (a: Point, b: Point, far: number): Point => {
  const k = far / (length(a, b) || 1);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
};

/** An arrow's shaft, stopping short of its tip, and the triangle that ends it. */
export function arrow(points: Point[], size: number) {
  const tip = points[points.length - 1], from = points[points.length - 2];
  const base = toward(tip, from, size);
  const dx = (tip[0] - base[0]) / 2, dy = (tip[1] - base[1]) / 2;
  const shaft = [...points.slice(0, -1), base];
  let long = 0;
  for (let i = 1; i < shaft.length; i++) long += length(shaft[i - 1], shaft[i]);
  return { d: `M${shaft.join("L")}`, head: `${tip} ${base[0] - dy * 1.3},${base[1] + dx * 1.3} ${base[0] + dy * 1.3},${base[1] - dx * 1.3}`, long };
}

/** How big the money is drawn. A message is smaller than money. */
export function coinSize(coin: string, label: string, phone: boolean): [number, number] {
  const note = coin === "note";
  if (phone) return [Math.max(note ? 66 : 92, label.length * 9 + 22), note ? 32 : 36];
  return [Math.max(note ? 80 : 108, label.length * (note ? 10 : 11.5) + 28), note ? 36 : 44];
}

/** The walk of one move over its arrows, and where along it each arrow begins. */
export function walk(c: Chart, legs: Leg[]) {
  const line: Point[] = [], far: number[] = [], spans: { from: number; to: number }[] = [];
  const add = (p: Point) => {
    far.push(line.length ? far[far.length - 1] + length(line[line.length - 1], p) : 0);
    line.push(p);
  };
  for (const leg of legs) {
    const points = c.arrows[leg.arrow]!.points;
    const run = leg.reverse ? [...points].reverse() : points;
    const last = line[line.length - 1];
    // Through the box between two arrows, keeping to right angles.
    if (last && last[0] !== run[0][0] && last[1] !== run[0][1]) add([run[0][0], last[1]]);
    run.forEach(add);
    spans.push({ from: far[far.length - run.length], to: far[far.length - 1] });
  }
  const total = far[far.length - 1] ?? 0;
  const at = (d: number): Point => {
    let i = 1;
    while (i < line.length - 1 && far[i] < d) i++;
    return toward(line[i - 1], line[i], d - far[i - 1]);
  };
  // A coin slips through a box it only passes, four times as fast as it runs along an arrow.
  const gaps = spans.slice(1).map((s, i) => ({ from: spans[i].to, to: s.from }));
  const clock = (d: number) => gaps.reduce((t, g) => t - 0.75 * Math.max(0, Math.min(d, g.to) - g.from), d);
  const where = (t: number) => {
    let lo = 0, hi = total;
    for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (clock(mid) < t) lo = mid; else hi = mid; }
    return hi;
  };
  /** Clear of the box it leaves and of the box it is going to. */
  const ends = ([w, h]: [number, number]): [number, number] => {
    const half = (a: Point, b: Point) => Math.min((Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? w : h) / 2, total * 0.3);
    return [half(line[0], line[1]), total - half(line[line.length - 2], line[line.length - 1])];
  };
  return { total, spans, at, clock, where, ends };
}
