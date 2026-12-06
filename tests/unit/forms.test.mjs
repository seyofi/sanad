import { test } from "node:test";
import { noPrivateText } from "./privacy.mjs";
import assert from "node:assert/strict";
import { load, plain } from "./load.mjs";

const { get } = await load();
const FORMS = plain(get("FORMS")), ORDER = plain(get("ORDER"));
const BLOCK_TYPES = ["fields", "bar", "table", "sig", "photos", "gap", "note", "statement"];

test("ORDER lists exactly the defined forms", () => {
  assert.deepEqual([...ORDER].sort(), Object.keys(FORMS).sort());
  assert.equal(new Set(ORDER).size, ORDER.length);
});

test("form codes and number prefixes are unique; names exist in both languages", () => {
  const codes = ORDER.map(i => FORMS[i].code), prefixes = ORDER.map(i => FORMS[i].prefix);
  assert.equal(new Set(codes).size, codes.length);
  assert.equal(new Set(prefixes).size, prefixes.length);
  for (const id of ORDER) { assert.ok(FORMS[id].ar && FORMS[id].en, id); assert.match(FORMS[id].code, /^F-PRC-\d\d$/); }
});

test("every block has a known type and every field is bilingual with a key", () => {
  for (const id of ORDER) for (const b of FORMS[id].blocks) {
    assert.ok(BLOCK_TYPES.includes(b.t), `${id}: unknown block ${b.t}`);
    if (b.t === "bar") assert.ok(b.ar && b.en, `${id}: bar needs both languages`);
    if (b.t === "note") assert.ok(b.ar && b.en);
  }
  for (const id of ORDER) for (const f of get("formFields")(id)) { assert.ok(f.k, id); assert.ok(f.ar && f.en, `${id}.${f.k} needs both languages`); }
});

test("top-level field keys are unique inside a form", () => {
  for (const id of ORDER) {
    const keys = [];
    for (const f of get("formFields")(id)) { keys.push(f.k); if (f.extra) keys.push(f.extra.k); }
    assert.equal(new Set(keys).size, keys.length, `${id}: duplicate field key in ${keys.join(",")}`);
  }
});

test("required keys and item rules point at real fields / columns", () => {
  for (const id of ORDER) {
    const f = FORMS[id], keys = new Set(); for (const x of get("formFields")(id)) keys.add(x.k);
    for (const k of f.required || []) assert.ok(keys.has(k), `${id}: required key ${k} is not a field`);
    if (f.itemRule) {
      const cols = new Set(); for (const b of f.blocks) if (b.t === "table") for (const c of b.cols) cols.add(c.k);
      for (const k of f.itemRule) assert.ok(cols.has(k), `${id}: item rule ${k} is not a column`);
    }
  }
});

test("cross-form references (from / ref) point at existing forms", () => {
  for (const id of ORDER) {
    for (const src of FORMS[id].from || []) assert.ok(FORMS[src], `${id}.from ${src}`);
    for (const f of get("formFields")(id)) if (f.ref) assert.ok(FORMS[f.ref], `${id}.${f.k}.ref ${f.ref}`);
  }
});

test("option lists are [value, ar, en] triples with unique values", () => {
  const check = (opts, where) => { const v = opts.map(o => o[0]); assert.equal(new Set(v).size, v.length, where); for (const o of opts) { assert.equal(o.length, 3, where); assert.ok(o[0] && o[1] && o[2], where); } };
  for (const id of ORDER) {
    for (const f of get("formFields")(id)) { if (f.opts) check(f.opts, `${id}.${f.k}`); if (f.extra && f.extra.opts) check(f.extra.opts, `${id}.${f.extra.k}`); }
    for (const b of FORMS[id].blocks) if (b.t === "table") for (const c of b.cols) if (c.opts) check(c.opts, `${id}.${b.k}.${c.k}`);
  }
});

test("tables: unique column keys, positive widths, fixed tables have one label per row", () => {
  for (const id of ORDER) for (const b of FORMS[id].blocks) {
    if (b.t !== "table") continue;
    const keys = b.cols.map(c => c.k); assert.equal(new Set(keys).size, keys.length, `${id}.${b.k}`);
    for (const c of b.cols) { assert.ok(c.w > 0, `${id}.${b.k}.${c.k} width`); assert.ok(c.ar && c.en); }
    assert.ok(b.n >= 1 && b.h > 0);
    if (b.fixed) { assert.equal(b.fixed.length, b.n, `${id}.${b.k}: fixed labels must equal row count`); assert.ok(b.cols.some(c => c.fixedcol)); }
  }
});

test("signature blocks: 2–6 bilingual roles", () => {
  for (const id of ORDER) for (const b of FORMS[id].blocks) if (b.t === "sig") {
    assert.ok(b.roles.length >= 2 && b.roles.length <= 6, id);
    for (const r of b.roles) { assert.equal(r.length, 2); assert.ok(r[0] && r[1]); }
    assert.ok(b.rows.length >= 1);
  }
});

test("only the Site Visit Report flows onto extra sheets, and it has growing findings + photos", () => {
  assert.deepEqual(ORDER.filter(i => FORMS[i].paginate), ["SVR"]);
  const t = FORMS.SVR.blocks.find(b => b.t === "table");
  assert.equal(t.k, "findings"); assert.equal(t.grow, 1);
  assert.ok(get("hasBlock")("SVR", "photos"));
  assert.ok(!get("hasBlock")("MR", "photos"));
});

test("rowsFor: fixed tables keep n rows; growing tables show filled rows + one spare", () => {
  const rowsFor = get("rowsFor"), fixed = get("formBlock")("MR", "table"), grow = get("formBlock")("SVR", "table");
  assert.equal(rowsFor(fixed, { "items.50.item": "x" }), fixed.n);
  assert.equal(rowsFor(grow, {}), grow.n);
  assert.equal(rowsFor(grow, { "findings.0.area": "a" }), grow.n, "never fewer than n");
  assert.equal(rowsFor(grow, { "findings.2.area": "a" }), grow.n + 1, "filling the last visible row adds one spare row");
  assert.equal(rowsFor(grow, { "findings.8.observation": "x" }), 10, "last filled row index 8 → 9 rows + 1 spare");
  assert.equal(rowsFor(grow, { "findings.5.owner": "   " }), grow.n, "whitespace does not count as filled");
  assert.equal(rowsFor(grow, { [`findings.${get("MAX_ROWS") - 1}.area`]: "x" }), get("MAX_ROWS"), "capped");
});

test("fieldLabel returns the label in the requested language", () => {
  assert.equal(get("fieldLabel")("MR", "project", "ar"), "المشروع");
  assert.equal(get("fieldLabel")("MR", "project", "en"), "Project");
  assert.equal(get("fieldLabel")("MR", "nope", "en"), "nope");
});

test("the form definitions carry no company-specific text", () => {
  const json = JSON.stringify(FORMS);
  noPrivateText(assert, json, "the form definitions");
});
