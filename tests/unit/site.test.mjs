// The introduction page (GitHub Pages): site/ → dist/site. It must be safe, complete, honest about the product, and in step with the brand.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { ROOT, load } from "./load.mjs";
import { noPrivateText } from "./privacy.mjs";
import { buildSite, loadContent, voucherTotals, VOUCHER } from "../../scripts/build-site.mjs";

const rd = f => fs.readFileSync(path.join(ROOT, f), "utf8");
let out, html, css, js;

before(() => {
  out = fs.mkdtempSync(path.join(os.tmpdir(), "sanad-site-"));
  const app = path.join(out, "stub-app.html"); fs.writeFileSync(app, "<!doctype html><title>stub</title>");
  buildSite({ outDir: path.join(out, "site"), appFile: app });
  html = fs.readFileSync(path.join(out, "site", "index.html"), "utf8");
  css = fs.readFileSync(path.join(out, "site", "landing.css"), "utf8");
  js = fs.readFileSync(path.join(out, "site", "landing.js"), "utf8");
});

const refs = h => [...h.matchAll(/\b(?:src|href)="([^"]*)"/g)].map(m => m[1]);

test("every text exists in both languages, in the right script, and is used (the build refuses otherwise)", () => {
  const c = loadContent();
  assert.ok(Object.keys(c).length > 80, "the page has its texts");
  assert.ok(!/\{\{/.test(html), "no unresolved placeholder is left in the page");
  for (const k of ["hero.h1", "flow.h2", "ledger.h2", "honest.h2", "final.h2"]) assert.ok(html.includes(c[k].ar) && html.includes(c[k].en), k + " is in the page in both languages");
});

test("the output folder has everything the page and the live demo need", () => {
  for (const f of ["index.html", "landing.css", "landing.js", "app.html", "manual.html", ".nojekyll", "fonts/Cairo-400.ttf", "fonts/Cairo-600.ttf", "fonts/Cairo-700.ttf",
    "img/logo-mark.svg", "img/logo-mark-reversed.svg", "img/apple-touch-icon.png", "img/social-preview.png", "img/dashboard-ar.png", "img/dashboard-en.png", "img/form-ar.png", "img/form-en.png"])
    assert.ok(fs.existsSync(path.join(out, "site", f)), f);
});

test("the example invoice in the hero is computed, and it adds up", () => {
  const t = voucherTotals();
  assert.deepEqual(t.amounts, [98000, 2220, 7200]);
  assert.equal(t.sub, 107420); assert.equal(t.vat, 16113); assert.equal(t.total, 123533);
  for (const s of ["98,000.00", "2,220.00", "7,200.00", "107,420.00", "16,113.00", "123,533.00"]) assert.ok(html.includes(s), s + " is shown");
  // an independent re-computation, in whole cents, with the product's own default VAT rate
  const settings = rd("src/js/03-settings.js"), vat = +/vat:\s*(\d+)/.exec(settings)[1];
  assert.equal(VOUCHER.vat, vat, "the VAT on the page is the product's default VAT rate");
  const cents = VOUCHER.lines.reduce((a, [q, p]) => a + Math.round(q * p * 100), 0);
  assert.equal(t.total * 100, cents + Math.round(cents * vat / 100));
});

test("the page names exactly the product's forms, with their real prefixes, codes and serial format", async () => {
  const { get } = await load(["00-core", "01-i18n", "02-forms"]);
  const forms = JSON.parse(JSON.stringify(get("ORDER").map(id => ({ id, prefix: get("FORMS")[id].prefix, code: get("FORMS")[id].code }))));
  const shown = [...html.matchAll(/<span class="badge">(\w+)<\/span>/g), ...html.matchAll(/<span class="code">(\w+)<\/span>/g)].map(m => m[1]);
  assert.deepEqual([...shown].sort(), forms.map(f => f.prefix).sort(), "the stages and supporting documents on the page are the product's forms, no more, no less");
  assert.ok(html.includes(`<b>${forms.length}</b>`), "the totals row counts the product's forms");
  const po = forms.find(f => f.prefix === "PO");
  assert.ok(html.includes(po.code), "the voucher shows the purchase order's own form code");
  assert.match(VOUCHER.serial, /^PO-\d{4}-\d{4}$/, "the example serial uses the product's numbering format");
  assert.ok(html.includes(VOUCHER.serial));
});

test("security: a strict policy, no inline script or style, nothing loaded from elsewhere", () => {
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
  assert.match(csp, /default-src 'none'/); assert.match(csp, /script-src 'self'(?:;|$)/); assert.match(csp, /style-src 'self'(?:;|$)/); assert.match(csp, /connect-src 'none'/);
  assert.ok(!/unsafe-inline|unsafe-eval/.test(csp), "the policy allows no inline code");
  assert.ok(!/\sstyle=|<style|\son[a-z]+=/i.test(html), "no style attribute, <style> element or event-handler attribute");
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) assert.ok(/\ssrc="landing\.js"/.test(m[1]) && !m[2].trim(), "the only script is landing.js");
  for (const r of refs(html)) {
    if (/^(#|mailto:)/.test(r)) continue;
    if (/^https?:/.test(r)) assert.ok(/^https:\/\/(github\.com\/seyofi\/sanad|seyofi\.github\.io\/sanad\/)/.test(r), "external address allowed: " + r);
  }
  for (const a of html.matchAll(/<a\b[^>]*href="https:[^"]*"[^>]*>/g)) assert.match(a[0], /rel="noopener"/, "external link opens safely: " + a[0]);
  assert.ok(!/@import|url\(\s*["']?https?:/i.test(css), "the stylesheet imports nothing from outside");
  assert.ok(!/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|eval\(|document\.write/.test(js), "the script makes no requests");
});

test("every link, image, font and anchor in the page points at something that exists", () => {
  const site = path.join(out, "site");
  for (const r of refs(html)) {
    if (/^(https?:|mailto:)/.test(r)) continue;
    if (r.startsWith("#")) { assert.ok(new RegExp(`\\bid="${r.slice(1)}"`).test(html) || r === "#top", "anchor target exists: " + r); continue; }
    assert.ok(fs.existsSync(path.join(site, r.split("?")[0])), "file exists: " + r);
  }
  for (const m of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) assert.ok(fs.existsSync(path.join(site, m[1])), "stylesheet file exists: " + m[1]);
  for (const id of [...html.matchAll(/<use href="#([\w-]+)"/g)].map(m => m[1])) assert.ok(html.includes(`<symbol id="${id}"`), "icon exists: " + id);
  for (const img of html.matchAll(/<img\b[^>]*>/g)) { assert.match(img[0], /\balt="/, "every image has an alt attribute: " + img[0]); assert.match(img[0], /\bwidth="\d+" height="\d+"/, "images reserve their space: " + img[0]); }
});

test("the page is a bilingual, accessible document", () => {
  assert.match(html, /<html lang="ar" dir="rtl" data-lang="ar"/);
  assert.equal((html.match(/<h1\b/g) || []).length, 1, "exactly one h1");
  assert.match(html, /<a class="skip" href="#main">/); assert.match(html, /<main id="main">/);
  assert.match(html, /data-set-lang="ar" aria-pressed="true"/); assert.match(html, /data-set-lang="en" aria-pressed="false"/);
  assert.ok(/prefers-reduced-motion/.test(css), "motion is switched off for people who ask for it");
  assert.ok(/:focus-visible/.test(css), "keyboard focus is visible");
  for (const m of html.matchAll(/<span class="l-(ar|en)" lang="(ar|en)">/g)) assert.equal(m[1], m[2], "language classes and lang attributes agree");
});

test("licence, owner and privacy: the notice is on the page and nothing of the original company is", () => {
  assert.match(html, /Required Notice: Copyright \(c\) 2026 Seyofi Intelligent Core/);
  assert.match(html, /<meta name="copyright" content="© 2026 Seyofi Intelligent Core — PolyForm Shield License 1\.0\.0">/);
  assert.ok(html.includes("PolyForm Shield 1.0.0") && html.includes("© 2026 Seyofi Intelligent Core"), "the footer states the licence and the owner");
  for (const [n, t] of [["index.html", html], ["landing.css", css], ["landing.js", js], ["content.json", rd("site/content.json")], ["index.template.html", rd("site/index.template.html")]]) noPrivateText(assert, t, n);
  assert.ok(!/[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(html), "no e-mail address on the page");
});

test("the page's colours are the brand's colours", () => {
  const brand = JSON.parse(rd("brand/brand.json")).colors;
  const want = { "--ink": brand.ink.hex, "--ink-deep": brand.inkDeep.hex, "--ink-soft": brand.inkSoft.hex, "--serial": brand.serial.hex, "--serial-ink": brand.serialInk.hex, "--paper": brand.paper.hex, "--ok": brand.verified.hex, "--warn": brand.caution.hex, "--gray": brand.gray.hex };
  const root = /:root\s*\{([^}]*)\}/.exec(css)[1];
  for (const [name, hex] of Object.entries(want)) assert.match(root, new RegExp(`${name}:\\s*${hex}\\b`, "i"), `${name} is ${hex}`);
  assert.ok(/font-family:\s*"Cairo"/.test(css) && /Cairo-700\.ttf/.test(css), "the brand font is used");
});

/* ---- landing.js: which language does a visitor get? ---- */
function visit({ search = "", saved = null, language = "en-US", storageBroken = false } = {}) {
  const attrs = {}, store = saved ? { "sanad-site-lang": saved } : {}, written = {};
  const root = { setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: k => attrs[k] ?? null };
  const doc = { documentElement: root, title: "", querySelectorAll: () => [], addEventListener: () => {} };
  const ls = storageBroken ? { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } } : { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; written[k] = v; } };
  vm.runInNewContext(js, { document: doc, location: { search }, navigator: { language }, localStorage: ls });
  return { lang: attrs.lang, dir: attrs.dir, dataLang: attrs["data-lang"], written };
}

test("language choice: the address wins, then the saved choice, then the browser; direction follows", () => {
  assert.deepEqual(visit({ language: "ar-SA" }), { lang: "ar", dir: "rtl", dataLang: "ar", written: {} });
  assert.deepEqual(visit({ language: "en-GB" }), { lang: "en", dir: "ltr", dataLang: "en", written: {} });
  assert.equal(visit({ language: "fr-FR" }).lang, "en", "other languages get English");
  assert.equal(visit({ search: "?lang=ar", saved: "en", language: "en-US" }).lang, "ar", "?lang=ar beats a saved English choice");
  assert.equal(visit({ search: "?x=1&lang=en", language: "ar-SA" }).lang, "en");
  assert.equal(visit({ saved: "ar", language: "en-US" }).lang, "ar", "a saved choice beats the browser");
  assert.equal(visit({ search: "?lang=xx", saved: "bogus", language: "ar-EG" }).lang, "ar", "nonsense is ignored");
  assert.equal(visit({ language: "ar-SA", storageBroken: true }).lang, "ar", "blocked storage does not break the page");
});
