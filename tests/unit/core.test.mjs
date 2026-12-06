import { test } from "node:test";
import assert from "node:assert/strict";
import { load, plain } from "./load.mjs";

const { get, run } = await load();
const f = name => get(name);

test("normDigits converts Arabic-Indic and Persian digits and separators", () => {
  assert.equal(f("normDigits")("١٢٣٤٫٥٠"), "1234.50");
  assert.equal(f("normDigits")("۱۲۳"), "123");
  assert.equal(f("normDigits")("1,234 567"), "1234567");
  assert.equal(f("normDigits")(null), "");
});

test("num parses mixed input and never returns NaN", () => {
  const num = f("num");
  assert.equal(num("١٥٫٧٥"), 15.75);
  assert.equal(num("abc"), 0);
  assert.equal(num(""), 0);
  assert.equal(num(undefined), 0);
  assert.equal(num("12 SAR"), 12);
});

test("round2 rounds half-up in a floating-point safe way", () => {
  const r = f("round2");
  assert.equal(r(1.005), 1.01);
  assert.equal(r(2.675), 2.68);
  assert.equal(r(0.1 + 0.2), 0.3);
  assert.equal(r(-1.005), -1);
});

test("money formats with 2 decimals and hides zero", () => {
  assert.equal(f("money")(1234.5), "1,234.50");
  assert.equal(f("money")(0), "");
});

test("asNum distinguishes empty text from a real number", () => {
  const a = f("asNum");
  assert.equal(a(""), null); assert.equal(a("abc"), null); assert.equal(a("0"), 0); assert.equal(a("12.5"), 12.5);
});

test("Arabic tafqit — whole riyals, grammar of 1 and 2, scales", () => {
  const t = f("tafqit");
  assert.equal(t(0), "");
  assert.equal(t(1), "فقط ريال سعودي واحد لا غير");
  assert.equal(t(2), "فقط ريالان سعوديان لا غير");
  assert.equal(t(100), "فقط مائة ريال سعودي لا غير");
  assert.equal(t(1234), "فقط ألف ومائتان وأربعة وثلاثون ريال سعودي لا غير");
  assert.equal(t(21), "فقط واحد وعشرون ريال سعودي لا غير");
  assert.equal(t(3000), "فقط ثلاثة آلاف ريال سعودي لا غير");
  assert.equal(t(11000), "فقط أحد عشر ألف ريال سعودي لا غير");
  assert.equal(t(1e9), "فقط مليار ريال سعودي لا غير");
  assert.equal(t(2500000), "فقط مليونان وخمسمائة ألف ريال سعودي لا غير");
  assert.equal(t(12345.67), "فقط اثنا عشر ألف وثلاثمائة وخمسة وأربعون ريال سعودي وسبعة وستون هللة لا غير");
});

test("Arabic tafqit — counted noun: plural for 3..10, dual loses its nun before the noun", () => {
  const t = f("tafqit");
  assert.equal(t(3), "فقط ثلاثة ريالات سعودية لا غير");
  assert.equal(t(10), "فقط عشرة ريالات سعودية لا غير");
  assert.equal(t(1003), "فقط ألف وثلاثة ريالات سعودية لا غير");
  assert.equal(t(11), "فقط أحد عشر ريال سعودي لا غير", "11 and above stay singular");
  assert.equal(t(200), "فقط مائتا ريال سعودي لا غير");
  assert.equal(t(2000), "فقط ألفا ريال سعودي لا غير");
  assert.equal(t(2000000), "فقط مليونا ريال سعودي لا غير");
  assert.equal(t(2200), "فقط ألفان ومائتا ريال سعودي لا غير");
});

test("Arabic tafqit — halalas use the right noun form", () => {
  const t = f("tafqit");
  assert.equal(t(0.01), "فقط هللة واحدة لا غير");
  assert.equal(t(0.02), "فقط هللتان لا غير");
  assert.equal(t(0.05), "فقط خمسة هللات لا غير");
  assert.equal(t(0.5), "فقط خمسون هللة لا غير");
  assert.equal(t(10.25), "فقط عشرة ريالات سعودية وخمسة وعشرون هللة لا غير");
  assert.equal(t(99.99), "فقط تسعة وتسعون ريال سعودي وتسعة وتسعون هللة لا غير");
});

test("tafqit is stable against floating-point noise and ignores sub-halala amounts", () => {
  const t = f("tafqit");
  assert.equal(t(0.1 + 0.2), t(0.3));
  assert.equal(t(0), "");
  assert.equal(t(0.004), "");
});

test("English amount in words", () => {
  const t = f("tafqitEn");
  assert.equal(t(0), "");
  assert.equal(t(1), "Saudi Riyals One Only");
  assert.equal(t(1234.56), "Saudi Riyals One Thousand Two Hundred Thirty-Four and Fifty-Six Halalas Only");
  assert.equal(t(0.75), "Saudi Riyals Seventy-Five Halalas Only");
  assert.equal(t(0.01), "Saudi Riyals One Halala Only", "singular halala");
  assert.equal(t(2.01), "Saudi Riyals Two and One Halala Only");
  assert.equal(t(1000000), "Saudi Riyals One Million Only");
  assert.equal(t(1000000000), "Saudi Riyals One Billion Only");
  assert.equal(t(21), "Saudi Riyals Twenty-One Only");
});

test("amountWords honours the language setting", () => {
  const w = f("amountWords");
  assert.match(w(5, "ar"), /^فقط/);
  assert.match(w(5, "en"), /^Saudi Riyals Five/);
  assert.match(w(5, "both"), /^فقط.* — Saudi Riyals Five/);
  assert.equal(w(0, "ar"), "");
});

test("IBAN: normalisation, length and mod-97 checksum", () => {
  const valid = "SA0380000000608010167519";               // ISO 13616 example for Saudi Arabia
  assert.equal(f("normalizeIban")("sa03 8000 0000 6080 1016 7519"), valid);
  assert.equal(f("normalizeIban")("0380000000608010167519"), valid);
  assert.equal(f("ibanChecksumOk")(valid), true);
  assert.equal(f("ibanValid")(valid), true);
  assert.equal(f("ibanChecksumOk")("SA0380000000608010167518"), false);
  assert.equal(f("ibanValid")("SA12"), false);
  assert.equal(f("normalizeIban")("SA" + "9".repeat(40)).length, 24);
});

test("csvCell neutralises spreadsheet formula injection and escapes quotes", () => {
  const c = f("csvCell");
  assert.equal(c("=1+1"), "\"'=1+1\"");
  assert.equal(c("+SUM(A1)"), "\"'+SUM(A1)\"");
  assert.equal(c("@cmd"), "\"'@cmd\"");
  assert.equal(c("-5"), "\"'-5\"");
  assert.equal(c('say "hi"'), '"say ""hi"""');
  assert.equal(c(null), '""');
  assert.equal(f("csvRow")(["a", "b,c"]), '"a","b,c"');
});

test("sqlStr doubles quotes and handles NULL", () => {
  const q = f("sqlStr");
  assert.equal(q("O'Brien"), "'O''Brien'");
  assert.equal(q(null), "NULL");
  assert.equal(q(undefined), "NULL");
  assert.equal(q("a';DROP TABLE x;--"), "'a'';DROP TABLE x;--'");
});

test("Hasher is incremental, deterministic and sensitive", () => {
  const H = f("Hasher"), h = f("hashText");
  assert.equal(h("hello"), new H().update("hel").update("lo").digest());
  assert.equal(h("hello"), h("hello"));
  assert.notEqual(h("hello"), h("hellp"));
  assert.notEqual(h(""), h(" "));
  assert.match(h("x"), /^[0-9a-f]{14}$/);
});

test("deepMerge merges plain objects and replaces arrays", () => {
  const m = f("deepMerge");
  assert.deepEqual(plain(m({ a: 1, b: { c: 2, d: 3 }, l: [1, 2] }, { b: { c: 9 }, l: [7] })), { a: 1, b: { c: 9, d: 3 }, l: [7] });
  const a = { x: { y: 1 } }; m(a, { x: { y: 2 } }); assert.equal(a.x.y, 1, "inputs are not mutated");
});

test("safeName removes characters that are illegal in file names", () => {
  assert.equal(f("safeName")('MR/2026:1?"<>|'), "MR_2026_1_____");
});

test("today() uses the LOCAL calendar date (not UTC)", () => {
  const d = new Date(2026, 0, 1, 0, 30);   // 00:30 local on 1 Jan — UTC would still say 31 Dec in UTC+3
  assert.equal(f("today")(d), "2026-01-01");
  assert.equal(f("today")(new Date(2026, 11, 31, 23, 59)), "2026-12-31");
});

test("debounce delays, can be cancelled and flushed", async () => {
  let n = 0; const d = run("debounce")(() => { n++; }, 20);
  d(); d(); d(); assert.equal(n, 0);
  await new Promise(r => setTimeout(r, 40)); assert.equal(n, 1);
  d(); d.cancel(); await new Promise(r => setTimeout(r, 40)); assert.equal(n, 1);
  d.flush(); assert.equal(n, 2);
});

test("uid values are unique and carry the prefix", () => {
  const u = f("uid"), s = new Set(); for (let i = 0; i < 2000; i++) s.add(u("r"));
  assert.equal(s.size, 2000); assert.ok([...s][0].startsWith("r"));
});

test("sqlStr drops NUL bytes (PostgreSQL refuses them) and leaves backslashes alone (standard SQL)", () => {
  const q = f("sqlStr");
  assert.equal(q("a" + String.fromCharCode(0) + "b"), "'ab'");
  assert.equal(q("x" + String.fromCharCode(92)), "'x" + String.fromCharCode(92) + "'");
});

test("deepMerge ignores __proto__ / constructor / prototype keys (no prototype tampering through merged settings)", () => {
  const m = f("deepMerge")({ a: 1, b: { c: 2 } }, JSON.parse('{"__proto__":{"polluted":1},"constructor":{"x":1},"prototype":{"y":1},"b":{"c":3,"d":4}}'));
  assert.equal({}.polluted, undefined);
  assert.equal(Object.getPrototypeOf(Object.getPrototypeOf(m)), null, "the merged object keeps the ordinary prototype");
  assert.equal(Object.hasOwn(m, "constructor"), false); assert.equal(Object.hasOwn(m, "prototype"), false);
  assert.deepEqual(JSON.parse(JSON.stringify(m)), { a: 1, b: { c: 3, d: 4 } });
});
