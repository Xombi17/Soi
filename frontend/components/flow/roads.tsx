import type { Move, Place } from "@/lib/flow/types";

export type Point = [number, number];
export type Size = { w: number; h: number; phone: boolean };

/** Where each coaster's middle lies, as fractions of the stage. `soi` and `jurors` share a corner. */
export const spots = (phone: boolean): Record<Place, Point> => phone
  ? { traveller: [0.5, 0.12], contract: [0.5, 0.5], seller: [0.25, 0.82], soi: [0.75, 0.82], jurors: [0.75, 0.82] }
  : { traveller: [0.13, 0.55], contract: [0.47, 0.5], seller: [0.84, 0.26], soi: [0.84, 0.745], jurors: [0.84, 0.745] };

/** A coaster's width in pixels. The pictures and the ends of each walk are measured from it. */
export function coaster({ w, h, phone }: Size, place: Place) {
  const [wide, tall] = phone
    ? place === "contract" ? [0.32, 0.17] : [0.26, 0.14]
    : place === "contract" ? [0.192, 0.41] : place === "traveller" ? [0.144, 0.31] : [0.13, 0.28];
  return Math.min(wide * w, tall * h);
}

const at = ({ w, h, phone }: Size, place: Place): Point => {
  const [x, y] = spots(phone)[place];
  return [x * w, y * h];
};

const rank = (p: Place) => (p === "traveller" ? 0 : p === "contract" ? 1 : p === "seller" ? 2 : 3);

/** The corners of the walk between two places, along the city blocks. */
function corners(size: Size, from: Place, to: Place): Point[] {
  if (rank(from) > rank(to)) return corners(size, to, from).reverse();
  const { w, h, phone } = size;
  const a = at(size, from), b = at(size, to);
  if (phone) {
    const cross = h * 0.66;
    if (from === "traveller" && to === "contract") return [a, b];
    if (from === "traveller") {
      const side = w * (to === "seller" ? 0.07 : 0.93);
      return [a, [side, a[1]], [side, cross], [b[0], cross], b];
    }
    return [a, [a[0], cross], [b[0], cross], b];
  }
  const west = w * 0.3, spine = w * 0.66, north = h * 0.14;
  if (from === "traveller" && to === "contract") return [a, [west, a[1]], [west, b[1]], b];
  // Money that does not stop at the contract takes the back lane, so nobody thinks it went in.
  if (from === "traveller") return [a, [west, a[1]], [west, north], [spine, north], [spine, b[1]], b];
  return [a, [spine, a[1]], [spine, b[1]], b];
}

export type Route = { d: string; line: Point[]; far: number[] };

export function shape(points: Point[], radius = 34): Route {
  const p = points.filter((q, i) => !i || Math.hypot(q[0] - points[i - 1][0], q[1] - points[i - 1][1]) > 1);
  const line: Point[] = [p[0]];
  let d = `M${p[0]}`;
  for (let i = 1; i < p.length - 1; i++) {
    const c = p[i];
    const toward = (q: Point): Point => {
      const len = Math.hypot(q[0] - c[0], q[1] - c[1]);
      const k = Math.min(radius, len / 2) / len;
      return [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k];
    };
    const a = toward(p[i - 1]), b = toward(p[i + 1]);
    d += `L${a}Q${c} ${b}`;
    for (let s = 0; s <= 8; s++) {
      const t = s / 8, u = 1 - t;
      line.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
    }
  }
  d += `L${p[p.length - 1]}`;
  line.push(p[p.length - 1]);
  const far = [0];
  for (let i = 1; i < line.length; i++) far.push(far[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  return { d, line, far };
}


/** The point a share of the way along, and the direction of travel there. */
export function along({ line, far }: Route, share: number): { x: number; y: number; dx: number; dy: number } {
  const want = share * far[far.length - 1];
  let i = 1;
  while (i < line.length - 1 && far[i] < want) i++;
  const [a, b] = [line[i - 1], line[i]];
  const len = far[i] - far[i - 1] || 1;
  const k = (want - far[i - 1]) / len;
  return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, dx: (b[0] - a[0]) / len, dy: (b[1] - a[1]) / len };
}

/** How far from a place's middle a coin starts or stops, so that neither it nor its tag sits on the picture. */
function clearance(size: Size, place: Place, dx: number, dy: number) {
  const c = coaster(size, place);
  if (Math.abs(dx) > Math.abs(dy)) return c / 2 + 30;
  // The picture stands well above its coaster.
  return dy < 0 ? c * 0.76 + 14 : c / 2 + 20;
}

/** The walk a coin takes: the streets between two places, from edge to edge. */
export function route(size: Size, from: Place, to: Place): Route {
  const full = shape(corners(size, from, to));
  const total = full.far[full.far.length - 1];
  const out = along(full, 0), in_ = along(full, 1);
  let s = clearance(size, from, out.dx, out.dy), e = clearance(size, to, -in_.dx, -in_.dy);
  const k = Math.min(1, (total * 0.8) / (s + e));
  s *= k;
  e *= k;
  const point = (far: number): Point => { const q = along(full, far / total); return [q.x, q.y]; };
  const line = [point(s), ...full.line.filter((_, i) => full.far[i] > s && full.far[i] < total - e), point(total - e)];
  const far = [0];
  for (let i = 1; i < line.length; i++) far.push(far[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  return { d: `M${line.join("L")}`, line, far };
}

/** Where a coin's tag hangs, in percent of its width: ahead of it when it leaves, behind it when it arrives, never over a place. */
export function tagShift(r: Route, share: number, end: number) {
  const from = -50 + 35 * along(r, 0).dx, to = -50 - 35 * along(r, 1).dx;
  return from + (to - from) * (share / end);
}

/** Money keeps to the right-hand side of the road, so money going back does not print over money that came. Messages share the middle. */
export function Trail({ size, move, hidden, old }: { size: Size; move: Move; hidden?: boolean; old?: boolean }) {
  const r = route(size, move.from, move.to);
  const end = move.stops ? 0.5 : 1;
  const lane = move.coin === "note" ? 0 : 6;
  const count = Math.floor((r.far[r.far.length - 1] * end) / 15);
  return (
    <g className="lv-trail" data-coin={move.coin} data-simulated={move.simulated || undefined} data-old={old || undefined}>
      {Array.from({ length: count + 1 }, (_, i) => {
        const share = count ? (i / count) * end : 0;
        const q = along(r, share);
        return <circle key={i} data-u={share} cx={q.x - q.dy * lane} cy={q.y + q.dx * lane} r="4" style={hidden ? { opacity: 0 } : undefined} />;
      })}
    </g>
  );
}

/** The streets themselves, running on past the places to the edges of the stage. */
export function Streets({ size, places }: { size: Size; places: Place[] }) {
  const { w, h, phone } = size;
  const paths = places.flatMap((a, i) => places.slice(i + 1).map((b) => shape(corners(size, a, b)).d));
  const t = at(size, "traveller"), s = at(size, "seller"), o = at(size, "soi");
  paths.push(...(phone
    ? [`M-40 ${h * 0.66}H${w + 40}`, `M${t} V-40`]
    : [`M-40 ${t[1]}H${t[0]}`, `M${s} H${w + 40}`, `M${o} H${w + 40}`, `M${w * 0.66} -40V${h + 40}`, `M${w * 0.3} ${h * 0.14}V${h + 40}`]));
  return (
    <>
      <g className="lv-kerb">{paths.map((d, i) => <path key={i} d={d} />)}</g>
      <g className="lv-road">{paths.map((d, i) => <path key={i} d={d} />)}</g>
    </>
  );
}
