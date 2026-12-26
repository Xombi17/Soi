import assert from "node:assert/strict";
import { test } from "node:test";
import { PIXEL, shape, spread } from "./pixels.ts";

const modules = (x: number, y: number, w: number, h: number) =>
  Array.from({ length: w * h }, (_, i) => `${x + (i % w)},${y + Math.floor(i / w)}`);

test("glyphs keep their size", () => {
  assert.deepEqual([shape("฿60").width, shape("฿60").height], [34, 18]);
  assert.deepEqual([shape("฿120").width, shape("฿120").height], [46, 18]);
  assert.deepEqual([shape("tick").width, shape("tick").height], [22, 18]);
  assert.throws(() => shape("x"));
});

test("every square gets a place and no pixel is left with a hole", () => {
  // 218 is the number of dark modules in the landing page's QR code; the others are the edges.
  for (const text of ["฿60", "฿120", "tick", "1234567890"]) {
    const { cells } = shape(text);
    for (const count of [cells.length, cells.length + 1, 218, cells.length * 4 - 1, cells.length * 4 + 7]) {
      if (count < cells.length) continue;
      const got = spread(cells, count);
      assert.equal(got.length, count);
      assert.deepEqual(
        new Set(got.flatMap((t) => modules(t.x, t.y, t.w, t.h))),
        new Set(cells.flatMap((c) => modules(c.x, c.y, PIXEL, PIXEL))),
      );
    }
  }
});

test("refuses a shape with more pixels than squares", () => {
  assert.throws(() => spread(shape("฿120").cells, 10));
});
