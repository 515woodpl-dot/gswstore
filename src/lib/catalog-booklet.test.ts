import test from "node:test";
import assert from "node:assert/strict";
import { imposeBookletPages } from "./catalog-booklet";

test("empty catalogs produce no printable sheets", () => {
  assert.deepEqual(imposeBookletPages([]), []);
});

test("a four-page bifold prints back cover beside front cover", () => {
  assert.deepEqual(imposeBookletPages([1, 2, 3, 4]), [[4, 1], [2, 3]]);
});

test("an eight-page booklet places inner and outer sheets in folding order", () => {
  assert.deepEqual(imposeBookletPages([1, 2, 3, 4, 5, 6, 7, 8]), [
    [8, 1], [2, 7], [6, 3], [4, 5],
  ]);
});

test("partial sheets receive blank panels without changing page order", () => {
  assert.deepEqual(imposeBookletPages([1]), [[null, 1], [null, null]]);
  assert.deepEqual(imposeBookletPages([1, 2, 3, 4, 5]), [
    [null, 1], [2, null], [null, 3], [4, 5],
  ]);
});

test("every catalog page appears once and inputs retain their original identity", () => {
  for (let count = 1; count <= 33; count += 1) {
    const pages = Array.from({ length: count }, (_, id) => ({ id }));
    const original = [...pages];
    const sides = imposeBookletPages(pages);
    const output = sides.flat();
    const nonblank = output.filter((page) => page !== null);
    assert.equal(sides.length, Math.ceil(count / 4) * 2);
    assert.equal(nonblank.length, count);
    assert.equal(new Set(nonblank).size, count);
    for (const page of pages) assert.ok(nonblank.includes(page));
    assert.deepEqual(pages, original);
  }
});
