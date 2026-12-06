import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./load.mjs";
import { scanKeys, loadDict } from "../../scripts/i18n-scan.mjs";

const ar = loadDict("ar"), en = loadDict("en");
const { keys: used, prefixes } = scanKeys();
const placeholders = s => [...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(",");
const hasArabic = s => /[؀-ۿ]/.test(s);

test("both dictionaries have exactly the same keys", () => {
  assert.deepEqual(Object.keys(ar).sort(), Object.keys(en).sort());
});

test("no empty translations", () => {
  for (const [k, v] of Object.entries(ar)) assert.ok(typeof v === "string" && v.trim(), `ar.${k}`);
  for (const [k, v] of Object.entries(en)) assert.ok(typeof v === "string" && v.trim(), `en.${k}`);
});

test("{placeholders} match between languages", () => {
  for (const k of Object.keys(ar)) assert.equal(placeholders(ar[k]), placeholders(en[k]), k);
});

test("the English interface contains no Arabic text (except the language switch button)", () => {
  const offenders = Object.entries(en).filter(([, v]) => hasArabic(v)).map(([k]) => k).sort();
  assert.deepEqual(offenders, ["top.lang", "top.langTitle"], "these two name the other language on purpose");
});

test("the Arabic interface actually is Arabic (not left in English)", () => {
  const english = Object.entries(ar).filter(([k, v]) => !hasArabic(v) && !/^(app\.|brand\.|fmt\.|top\.lang)/.test(k) && !/^[A-Z0-9 ./+&:()-]+$/.test(v)).map(([k, v]) => `${k}=${v}`);
  assert.deepEqual(english, [], "untranslated Arabic entries");
});

test("every key used in the code or the HTML exists in both dictionaries", () => {
  const missing = used.filter(k => !(k in ar) || !(k in en));
  assert.deepEqual(missing, []);
  assert.ok(used.length > 200, "scanner found the keys");
});

test("no dictionary entry is dead (every key is used, or sits under a dynamic prefix)", () => {
  const usedSet = new Set(used), dead = Object.keys(ar).filter(k => !usedSet.has(k) && !prefixes.some(p => k.startsWith(p)));
  assert.deepEqual(dead, []);
});

test("t(): placeholders, language switch, fallback to the other language and then to the key", async () => {
  const L = await load();
  const t = L.get("t");
  L.run('LANG = "ar"');
  const first = Object.keys(ar).find(k => /\{\w+\}/.test(ar[k]));
  assert.equal(t(first, { form: "X", no: "Y", time: "Z", n: 5, count: 5 }).includes("{"), false, "all known placeholders replaced");
  assert.ok(t(first).includes("{"), "unfilled placeholders are left visible rather than crashing");
  L.run('LANG = "en"');
  assert.equal(t("top.lang"), en["top.lang"]);
  L.run('LANG = "ar"');
  assert.equal(t("top.lang"), ar["top.lang"]);
  assert.equal(t("no.such.key"), "no.such.key");
});

test("pick() and isRTL() follow the language; detectLang() reads the browser language", async () => {
  const L = await load();
  L.run('LANG = "en"'); assert.equal(L.run('pick("ع", "E")'), "E"); assert.equal(L.run("isRTL()"), false);
  L.run('LANG = "ar"'); assert.equal(L.run('pick("ع", "E")'), "ع"); assert.equal(L.run("isRTL()"), true);
  assert.equal(L.run("detectLang()"), "ar");
  L.ctx.navigator.language = "en-GB"; assert.equal(L.run("detectLang()"), "en");
  L.ctx.navigator.language = "ar-EG"; assert.equal(L.run("detectLang()"), "ar");
  L.ctx.navigator.language = "fr-FR"; assert.equal(L.run("detectLang()"), "en", "unknown languages fall back to English");
});

test("fmtStamp renders ISO time as local-looking text with Latin digits", async () => {
  const L = await load();
  assert.equal(L.run('fmtStamp("2030-01-05T09:30:00.000Z")'), "2030-01-05 09:30");
  assert.equal(L.run("fmtStamp()"), "");
});

test("the form definitions are fully bilingual (names, fields, columns, options, notes)", async () => {
  const L = await load(); const FORMS = JSON.parse(JSON.stringify(L.get("FORMS")));
  const bi = (o, where) => { assert.ok(o.ar && o.en, where); assert.ok(hasArabic(Array.isArray(o.ar) ? o.ar.join("") : o.ar), `${where}: ar must be Arabic`); assert.ok(!hasArabic(Array.isArray(o.en) ? o.en.join("") : o.en), `${where}: en must not contain Arabic`); };
  for (const [id, f] of Object.entries(FORMS)) {
    bi(f, id);
    for (const b of f.blocks) {
      if (b.t === "bar" || b.t === "note" || b.t === "statement") bi(b, `${id}.${b.t}`);
      if (b.t === "photos") bi(b.bar, `${id}.photos`);
      if (b.t === "fields") for (const row of b.rows) for (const x of row) { bi(x, `${id}.${x.k}`); for (const o of x.opts || []) bi({ ar: o[1], en: o[2] }, `${id}.${x.k}.opt`); if (x.extra) bi(x.extra, `${id}.${x.extra.k}`); }
      if (b.t === "table") { for (const c of b.cols) { bi(c, `${id}.${b.k}.${c.k}`); for (const o of c.opts || []) bi({ ar: o[1], en: o[2] }, `${id}.${b.k}.${c.k}.opt`); } for (const fx of b.fixed || []) bi({ ar: fx[0], en: fx[1] }, `${id}.${b.k}.fixed`); }
      if (b.t === "sig") for (const r of b.roles) bi({ ar: r[0], en: r[1] }, `${id}.sig`);
    }
  }
});
