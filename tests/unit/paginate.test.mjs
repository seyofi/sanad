import { test } from "node:test";
import assert from "node:assert/strict";
import { load, plain } from "./load.mjs";

const { get } = await load();
const paginate = (u, c, tol) => plain(get("paginate")(u, c, tol));
const flat = pages => pages.flat();

test("an empty document still has one (empty) sheet", () => {
  assert.deepEqual(paginate([], { first: 100, rest: 100 }), [[]]);
});

test("everything that fits stays on one sheet", () => {
  assert.deepEqual(paginate([{ h: 30 }, { h: 30 }, { h: 30 }], { first: 100, rest: 100 }), [[0, 1, 2]]);
});

test("overflow opens new sheets; the first sheet may have a different capacity", () => {
  const units = Array.from({ length: 10 }, () => ({ h: 100 }));
  assert.deepEqual(paginate(units, { first: 350, rest: 500 }), [[0, 1, 2], [3, 4, 5, 6, 7], [8, 9]]);
});

test("a tiny tolerance absorbs sub-pixel rounding", () => {
  const u = [{ h: 50.3 }, { h: 50.3 }];
  assert.equal(paginate(u, { first: 100.6, rest: 100 }).length, 1);
  assert.equal(paginate(u, { first: 100.0, rest: 100 }).length, 2);
});

test("keepNext: a section bar never sits alone at the bottom of a sheet", () => {
  const u = [{ h: 100 }, { h: 60 }, { h: 30, keepNext: true }, { h: 100 }];
  assert.deepEqual(paginate(u, { first: 200, rest: 200 }), [[0, 1], [2, 3]]);
});

test("keepNext chains of several units move together", () => {
  const u = [{ h: 120 }, { h: 20, keepNext: true }, { h: 20, keepNext: true }, { h: 50 }];
  assert.deepEqual(paginate(u, { first: 200, rest: 200 }), [[0], [1, 2, 3]]);
});

test("table header is repeated on every sheet the table touches (its height is charged again)", () => {
  const rows = Array.from({ length: 4 }, () => ({ h: 50, group: "t", head: 20 }));
  assert.deepEqual(paginate(rows, { first: 150, rest: 150 }), [[0, 1], [2, 3]]);
  const noHead = rows.map(r => ({ h: r.h, group: r.group, head: 0 }));
  assert.deepEqual(paginate(noHead, { first: 150, rest: 150 }), [[0, 1, 2], [3]]);
});

test("the header cost is charged once per sheet, not per row", () => {
  const rows = Array.from({ length: 3 }, () => ({ h: 30, group: "t", head: 20 }));
  assert.equal(paginate(rows, { first: 110, rest: 110 }).length, 1);  // 20 + 3×30 = 110
});

test("a unit taller than a sheet gets a sheet of its own and never loops forever", () => {
  assert.deepEqual(paginate([{ h: 50 }, { h: 900 }, { h: 40 }], { first: 300, rest: 300 }), [[0], [1], [2]]);
  assert.deepEqual(paginate([{ h: 900 }], { first: 300, rest: 300 }), [[0]], "no leading empty sheet");
});

test("property: every unit appears exactly once and in order; no sheet exceeds its capacity", () => {
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let round = 0; round < 300; round++) {
    const n = 1 + Math.floor(rnd() * 60);
    const units = Array.from({ length: n }, () => ({ h: 5 + Math.floor(rnd() * 120) }));
    const caps = { first: 200 + Math.floor(rnd() * 300), rest: 300 + Math.floor(rnd() * 400) };
    const pages = paginate(units, caps);
    assert.deepEqual(flat(pages), Array.from({ length: n }, (_, i) => i), "coverage and order");
    pages.forEach((p, k) => {
      assert.ok(p.length > 0, "no empty sheets");
      const used = p.reduce((a, i) => a + units[i].h, 0), cap = k === 0 ? caps.first : caps.rest;
      if (p.length > 1) assert.ok(used <= cap + 0.5, `sheet ${k} used ${used} > ${cap}`);
    });
  }
});

test("property: with keepNext and table groups every unit is still placed once, in order", () => {
  let seed = 99; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let round = 0; round < 200; round++) {
    const n = 1 + Math.floor(rnd() * 50);
    const units = Array.from({ length: n }, (_, i) => ({ h: 10 + Math.floor(rnd() * 80), keepNext: rnd() < 0.15 && i < n - 1, group: rnd() < 0.6 ? "g" + Math.floor(i / 12) : undefined, head: 18 }));
    const pages = paginate(units, { first: 350, rest: 500 });
    assert.deepEqual(flat(pages), Array.from({ length: n }, (_, i) => i));
  }
});

test("layoutSignature changes when the layout changes and is stable otherwise", () => {
  const sig = get("layoutSignature");
  assert.equal(sig([[0, 1], [2]], ["a", "b", "c"]), "a,b|c");
  assert.equal(sig([[0, 1], [2]], ["a", "b", "c"]), sig([[0, 1], [2]], ["a", "b", "c"]));
  assert.notEqual(sig([[0], [1, 2]], ["a", "b", "c"]), sig([[0, 1], [2]], ["a", "b", "c"]));
});

test("sheetCount", () => {
  assert.equal(get("sheetCount")(Array.from({ length: 9 }, () => ({ h: 100 })), { first: 300, rest: 300 }), 3);
});
