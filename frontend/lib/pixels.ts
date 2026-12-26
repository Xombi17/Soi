/** Pixel type made of the same squares as a QR code. Everything is measured in modules. */
export type Cell = { x: number; y: number };
export type Target = Cell & { w: number; h: number };
export type Shape = { cells: Cell[]; width: number; height: number };

/** One pixel of the type is this many modules each way. */
export const PIXEL = 2;

const FONT: Record<string, string> = {
  "0": ".###. #...# #...# #...# #...# #...# .###.",
  "1": "..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.",
  "2": ".###. #...# ....# ...#. ..#.. .#... #####",
  "3": "####. ....# ....# .###. ....# ....# ####.",
  "4": "...#. ..##. .#.#. #..#. ##### ...#. ...#.",
  "5": "##### #.... ####. ....# ....# #...# .###.",
  "6": ".###. #.... #.... ####. #...# #...# .###.",
  "7": "##### ....# ...#. ..#.. .#... .#... .#...",
  "8": ".###. #...# #...# .###. #...# #...# .###.",
  "9": ".###. #...# #...# .#### ....# ....# .###.",
  // Two rows taller than a digit: the stem sticks out above and below.
  "฿": "..#.. ####. #.#.# #.#.# ####. #.#.# #.#.# ####. ..#..",
  tick: ".........## ........### .......###. ......###.. ##...###... ###.###.... .#####..... ..###...... ...#.......",
};

export function shape(text: string): Shape {
  const glyphs = (text === "tick" ? ["tick"] : [...text]).map((c) => {
    if (!Object.hasOwn(FONT, c)) throw new Error(`No pixel glyph for ${c}`);
    return FONT[c].split(" ");
  });
  const rows = Math.max(...glyphs.map((g) => g.length));
  const cells: Cell[] = [];
  let left = 0;
  for (const glyph of glyphs) {
    const top = (rows - glyph.length) / 2;
    glyph.forEach((row, y) => [...row].forEach((dot, x) => { if (dot === "#") cells.push({ x: (left + x) * PIXEL, y: (top + y) * PIXEL }); }));
    left += glyph[0].length + 1;
  }
  return { cells, width: (left - 1) * PIXEL, height: rows * PIXEL };
}

const whole = ({ x, y }: Cell): Target[] => [{ x, y, w: PIXEL, h: PIXEL }];
const halves = ({ x, y }: Cell): Target[] => [0, 1].map((i) => ({ x: x + i, y, w: 1, h: PIXEL }));
const quarters = ({ x, y }: Cell): Target[] => [0, 1, 2, 3].map((i) => ({ x: x + (i % 2), y: y + (i >> 1), w: 1, h: 1 }));

/** Exactly `count` places that together cover every pixel: pixels are cut finer as squares allow, and spare squares double up. */
export function spread(cells: Cell[], count: number): Target[] {
  if (!cells.length || count < cells.length) throw new Error("Too few squares for this shape");
  let extra = count - cells.length;
  const fours = Math.min(cells.length, Math.floor(extra / 3));
  extra -= fours * 3;
  const twos = Math.min(cells.length - fours, extra);
  extra -= twos;
  const out = cells.flatMap((c, i) => (i < fours ? quarters(c) : i < fours + twos ? halves(c) : whole(c)));
  const n = out.length;
  for (let i = 0; i < extra; i++) out.push(out[Math.floor((i * n) / extra) % n]);
  return out;
}
