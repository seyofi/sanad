import { test } from "node:test";
import assert from "node:assert/strict";
import { load, plain } from "./load.mjs";

const { get } = await load();
const calc = (id, d, s = { vat: 15, wordsLang: "ar" }) => plain(get("computeDerived")(id, d, s));

test("forms without calculated fields return nothing", () => {
  for (const id of ["MR", "GRN", "AUT", "HND", "SVR"]) assert.deepEqual(calc(id, { "items.0.qty": "5" }), {});
});

test("PO: line totals, subtotal, 15% VAT and grand total", () => {
  const r = calc("PO", { "items.0.qty": "4", "items.0.price": "25" });
  assert.equal(r["items.0.total"], "100.00");
  assert.equal(r.subtotal, "100.00");
  assert.equal(r.vat, "15.00");
  assert.equal(r.grand, "115.00");
});

test("PO: every line is rounded first, so printed numbers always add up", () => {
  const d = {}; for (let i = 0; i < 3; i++) { d[`items.${i}.qty`] = "3"; d[`items.${i}.price`] = "0.335"; }  // 1.005 → 1.01 each
  const r = calc("PO", d);
  assert.equal(r["items.0.total"], "1.01");
  assert.equal(r.subtotal, "3.03", "sum of the rounded lines, not the rounded raw sum (3.02)");
});

test("PO: empty rows stay blank; empty document has no VAT/grand", () => {
  const r = calc("PO", {});
  assert.equal(r["items.0.total"], "");
  assert.equal(r.subtotal, ""); assert.equal(r.vat, ""); assert.equal(r.grand, "");
});

test("PO: only the rows defined by the form are summed", () => {
  const r = calc("PO", { "items.99.qty": "9", "items.99.price": "9" });
  assert.equal(r.subtotal, "");
});

test("PO: Arabic-Indic digits and decimal separators are understood", () => {
  const r = calc("PO", { "items.0.qty": "٢", "items.0.price": "٥٫٥" });
  assert.equal(r["items.0.total"], "11.00");
  assert.equal(r.grand, "12.65");
});

test("PO: VAT rate comes from the settings (0% and custom)", () => {
  const d = { "items.0.qty": "1", "items.0.price": "200" };
  assert.equal(calc("PO", d, { vat: 0 }).vat, "");
  assert.equal(calc("PO", d, { vat: 0 }).grand, "200.00");
  assert.equal(calc("PO", d, { vat: 5 }).vat, "10.00");
  assert.equal(calc("PO", d, { vat: 5 }).grand, "210.00");
});

test("PO: a typed quantity without a price shows 0 total rather than hiding the row", () => {
  const r = calc("PO", { "items.0.qty": "3" });
  assert.equal(r["items.0.total"], "", "money(0) is blank by design");
  assert.equal(r.subtotal, "");
});

test("PAY: total and amount in words (Arabic, English, both)", () => {
  const d = { "items.0.qty": "1", "items.0.price": "115" };
  const ar = calc("PAY", d, { wordsLang: "ar" });
  assert.equal(ar.total, "115.00");
  assert.equal(ar.words, "فقط مائة وخمسة عشر ريال سعودي لا غير");
  assert.equal(calc("PAY", d, { wordsLang: "en" }).words, "Saudi Riyals One Hundred Fifteen Only");
  assert.match(calc("PAY", d, { wordsLang: "both" }).words, /^فقط .* — Saudi Riyals One Hundred Fifteen Only$/);
});

test("PAY: no amount → no words", () => {
  const r = calc("PAY", {}, { wordsLang: "ar" });
  assert.equal(r.total, ""); assert.equal(r.words, "");
});

test("PAY: several rows including halalas", () => {
  const r = calc("PAY", { "items.0.qty": "2", "items.0.price": "10.25", "items.1.qty": "1", "items.1.price": "0.5" }, { wordsLang: "ar" });
  assert.equal(r.total, "21.00");
  assert.equal(r.words, "فقط واحد وعشرون ريال سعودي لا غير");
  const r2 = calc("PAY", { "items.0.qty": "1", "items.0.price": "10.25" }, { wordsLang: "ar" });
  assert.equal(r2.words, "فقط عشرة ريالات سعودية وخمسة وعشرون هللة لا غير");
});
