// The user manual must stay in step with the system: these tests are what makes it "update automatically".
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFeatures, loadForms, collectUiIds, validate, parseBody, blocksHtml, blocksMd, buildManual, staleDocs, readVersion } from "../../scripts/lib/manual.mjs";
import { build } from "../../scripts/build.mjs";

const DOC_EN = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../docs/MANUAL.en.md");
const clone = x => JSON.parse(JSON.stringify(x));
const F = readFeatures(), forms = loadForms(), UI = collectUiIds();
const problems = (f = F) => validate(f, forms, readVersion(), UI);
const hasAr = s => /[؀-ۿ]/.test(s);

test("features.json agrees with the code: no problems reported", () => {
  assert.deepEqual(problems(), []);
});

test("every form has a description in both languages, and every button/dialog in the interface is documented", () => {
  for (const id of forms.ORDER) { assert.ok(F.forms[id].purpose.ar && F.forms[id].purpose.en, id); assert.ok(F.forms[id].tip.ar && F.forms[id].tip.en, id); }
  const claimed = new Set(F.features.flatMap(f => f.ui)); const undoc = new Set(F.undocumented.ids);
  assert.ok(UI.length > 30, "the scan finds the interface");
  for (const u of UI) assert.ok(claimed.has(u) || undoc.has(u), `#${u} is documented`);
});

/* ---- the guards really fire (negative tests) ---- */
test("guard: a new button nobody documented is reported", () => {
  const p = validate(F, forms, readVersion(), [...UI, "btnBrandNewThing"]);
  assert.ok(p.some(x => x.includes("btnBrandNewThing") && x.includes("no feature documents")), p.join("\n"));
});
test("guard: a documented button that was removed from the code is reported", () => {
  const p = validate(F, forms, readVersion(), UI.filter(u => u !== "btnBackup"));
  assert.ok(p.some(x => x.includes("btnBackup") && x.includes("no longer exists")));
});
test("guard: a new form without a manual entry is reported; a stale form entry too", () => {
  const f2 = clone(forms); f2.FORMS.XYZ = clone(f2.FORMS.MR); f2.ORDER.push("XYZ");
  assert.ok(validate(F, f2, readVersion(), UI).some(x => x.startsWith("forms.XYZ")));
  const F2 = clone(F); F2.forms.OLD = F2.forms.MR;
  assert.ok(validate(F2, forms, readVersion(), UI).some(x => x.includes("forms.OLD")));
});
test("guard: a version bump without a changelog entry / features version is reported", () => {
  const p = validate(F, forms, "9.9.9", UI);
  assert.ok(p.some(x => x.includes("9.9.9") && x.includes("changelog")), p.join("\n"));
  assert.ok(p.some(x => x.includes("must equal package.json version")));
});
test("guard: a feature written in one language only, or with a different structure, is reported", () => {
  const A = clone(F); A.features[1].title.en = "";
  assert.ok(validate(A, forms, readVersion(), UI).some(x => x.includes('missing "en"')));
  const B = clone(F); B.features[1].body.en = B.features[1].body.en.slice(0, -1);
  assert.ok(validate(B, forms, readVersion(), UI).some(x => x.includes("same structure")));
  const C = clone(F); C.features[1].body.ar[0] = "english only text";
  assert.ok(validate(C, forms, readVersion(), UI).some(x => x.includes("no Arabic letters")));
  const D = clone(F); D.features[1].body.en[0] = "مرحبا " + D.features[1].body.en[0];
  assert.ok(validate(D, forms, readVersion(), UI).some(x => x.includes("contains Arabic letters")));
});
test("guard: broken links, duplicate ids and double claims are reported", () => {
  const A = clone(F); A.features[1].body.ar.push("انظر [هنا](#nope)"); A.features[1].body.en.push("See [here](#nope)");
  assert.ok(validate(A, forms, readVersion(), UI).some(x => x.includes("broken link")));
  const B = clone(F); B.features[2].id = B.features[1].id;
  assert.ok(validate(B, forms, readVersion(), UI).some(x => x.includes("duplicate feature id")));
  const C = clone(F); C.features[2].ui = [...C.features[2].ui, F.features[1].ui[0]];
  assert.ok(validate(C, forms, readVersion(), UI).some(x => x.includes("claimed by both")));
});

/* ---- markup ---- */
test("mini-markup: paragraphs, lists, steps, headings and tips parse; HTML is escaped; links resolve", () => {
  const b = parseBody(["## Head", "text", "- a", "- b", "1. one", "2. two", "> careful"]);
  assert.deepEqual(b.map(x => x.t), ["h", "p", "ul", "ol", "tip"]);
  assert.deepEqual(b[2].items, ["a", "b"]); assert.deepEqual(b[3].items, ["one", "two"]);
  const h = blocksHtml(parseBody(["<script>alert(1)</script> **bold** `code` [go](#faq)"]), "en");
  assert.ok(!h.includes("<script>"), h); assert.match(h, /&lt;script&gt;/); assert.match(h, /<b>bold<\/b>/); assert.match(h, /<code>code<\/code>/); assert.match(h, /data-sec="faq"/);
  assert.match(blocksMd(b, "en"), /### Head/); assert.match(blocksMd(b, "en"), /1\. one/); assert.match(blocksMd(b, "ar"), /ملاحظة/);
});

/* ---- output ---- */
test("the generated manual covers every form and feature in both languages, with matching sections", () => {
  const m = buildManual();
  assert.deepEqual(m.app.ar.map(s => s.id), m.app.en.map(s => s.id), "same sections in both languages");
  for (const id of ["overview", "start", "forms", "svr", "export", "database", "backup", "zoom", "language", "settings", "shortcuts", "faq", "help", "about"]) assert.ok(m.app.en.some(s => s.id === id), id);
  for (const L of ["ar", "en"]) {
    const text = m.app[L].map(s => s.title + " " + s.html).join(" ");
    for (const id of forms.ORDER) assert.ok(text.includes(forms.FORMS[id][L]), `${L} manual mentions ${id}`);
    for (const f of F.features) assert.ok(m.app[L].some(s => s.id === f.id && s.title === f.title[L]), `${L} section ${f.id}`);
    assert.ok(text.includes(readVersion()), "mentions the current version");
  }
  assert.ok(m.app.ar.every(s => hasAr(s.title)) && m.app.en.every(s => !hasAr(s.title)), "section titles are in the right language");
  assert.ok(!m.app.en.some(s => hasAr(s.html.replace(/<[^>]+>/g, ""))), "the English manual contains no Arabic text");
  assert.ok(m.app.ar.every(s => hasAr(s.html)), "every Arabic section contains Arabic text");
});

test("the manual is deterministic and the files on disk are up to date", () => {
  assert.deepEqual(buildManual().files, buildManual().files);
  assert.deepEqual(staleDocs(), [], "run `npm run build` (or `npm run docs`) to regenerate docs/");
  assert.deepEqual(Object.keys(buildManual().files).sort(), ["CHANGELOG.md", "docs/MANUAL.ar.md", "docs/MANUAL.en.md", "docs/manual.html"], "the generated set includes CHANGELOG.md");
});

test("the Markdown manuals have a contents list whose anchors all exist", () => {
  const m = buildManual();
  for (const L of ["ar", "en"]) {
    const md = m.md[L], links = [...md.matchAll(/\]\(#([a-z0-9-]+)\)/g)].map(x => x[1]);
    assert.ok(links.length > 20);
    for (const l of new Set(links)) assert.ok(md.includes(`<a id="${l}"></a>`), `${L}: anchor ${l}`);
  }
  assert.match(m.md.ar, /^<div dir="rtl">/);
});

test("the single-file HTML manual has both languages, a language switch, and no script injection", () => {
  const h = buildManual().html;
  assert.match(h, /id="m-ar"/); assert.match(h, /<main[^>]*hidden[^>]*id="m-en"/); assert.match(h, /id="b-en"/);
  assert.ok(!/<script>[^<]*alert/.test(h));
  assert.ok((h.match(/<script>/g) || []).length === 1, "only the language-switch script");
});

test("the build embeds the manual in the app, and 'docs' are not written when asked not to", async () => {
  const out = path.join(os.tmpdir(), `sanad-manual-${Date.now()}.html`);
  const before = fs.statSync(DOC_EN).mtimeMs;
  await build({ outFile: out, writeFiles: false });
  const html = fs.readFileSync(out, "utf8");
  const m = buildManual();
  assert.ok(html.includes("const MANUAL_DATA="), "manual data is embedded");
  assert.ok(html.includes(JSON.stringify(m.app.en[0].title).slice(1, -1)), "the English overview title is embedded");
  assert.ok(html.includes(m.app.ar[1].title), "the Arabic quick-start title is embedded");
  fs.unlinkSync(out);
  assert.equal(fs.statSync(DOC_EN).mtimeMs, before, "writeFiles:false leaves docs untouched");
});
