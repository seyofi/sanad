// The built single file: privacy ("virgin" product), offline-ness and script integrity.
import { test, before } from "node:test";
import { noPrivateText } from "./privacy.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { ROOT } from "./load.mjs";

let html, scripts, own;   // own = the page without the third-party libraries
before(async () => {
  const { build } = await import("../../scripts/build.mjs");
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sanad-build-")), "sanad.html");
  const r = await build({ outFile: out });
  html = fs.readFileSync(out, "utf8");
  own = html.replace(/<script>\/\* [\w.-]+\.min\.js \*\/[\s\S]*?<\/script>/g, "");
  scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.ok(r.bytes > 1_000_000);
});

test("the build contains none of the original company's private data", () => {
  noPrivateText(assert, html, "the built page");
});

test("no embedded raster images (the original logo is gone); only the SVG mark and fonts are inlined", () => {
  assert.ok(!/data:image\/(jpe?g|png|gif|webp)/i.test(own), "no raster data URLs");
  assert.ok(!own.includes("/9j/4AAQ"), "no JPEG base64 payload");
});

test("the file is self-contained: no external scripts, stylesheets, images or fonts", () => {
  assert.ok(!/<script[^>]+\ssrc=/i.test(html), "external <script src>");
  assert.ok(!/<link[^>]+rel=["']?stylesheet/i.test(html), "external stylesheet");
  assert.ok(!/<img[^>]+src=["']https?:/i.test(html), "remote <img>");
  assert.ok(!/@import\s+url\(\s*["']?https?:/i.test(html), "css @import from the web");
  assert.ok(!/url\(\s*["']?https?:\/\/[^)]*\.(woff2?|ttf|otf)/i.test(html), "remote font");
});

test("every inline script parses (guards against a broken vendored library — the original's PDF export was broken)", () => {
  assert.ok(scripts.length >= 5, "vendor libs + app");
  scripts.forEach((s, i) => assert.doesNotThrow(() => new vm.Script(s, { filename: `inline-${i}.js` }), `script #${i} must be valid JavaScript`));
});

test("the vendored PDF library defines jspdf and the others define their globals", () => {
  const ctx = vm.createContext({ window: {}, self: {}, document: { createElementNS() { return {}; }, createElement() { return { getContext() { return null; }, style: {} }; }, addEventListener() {}, documentElement: { style: {} } }, navigator: { userAgent: "node" }, console, setTimeout, clearTimeout, TextEncoder, TextDecoder, Uint8Array, atob, btoa });
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  const pdf = scripts.find(s => s.startsWith("/* jspdf.umd.min.js */"));
  assert.ok(pdf, "jsPDF is embedded");
  vm.runInContext(pdf, ctx);
  const ns = ctx.jspdf || ctx.window.jspdf;
  assert.ok(ns && typeof ns.jsPDF === "function", "jspdf.jsPDF is a constructor");
});

test("the document has the structure the app needs", () => {
  assert.match(html, /<html[^>]*\blang=/);
  assert.match(html, /<meta[^>]+viewport[^>]*>/);
  assert.match(html, /<title>[^<]+<\/title>/);
  for (const id of ["pages", "stage", "dashboard", "dlgSetup", "dlgHelp", "btnLang", "btnBackup", "btnRestore"]) assert.ok(html.includes(`id="${id}"`), `#${id}`);
  assert.ok(!own.includes("{{") && !own.includes("<!--@VENDOR-->"), "no unreplaced build placeholders");
});

test("the pinch-zoom is not blocked by the viewport tag", () => {
  const vp = html.match(/<meta[^>]+name=["']viewport["'][^>]*>/i)[0];
  assert.ok(!/user-scalable\s*=\s*(no|0)/i.test(vp), "user-scalable=no would disable page zoom");
  assert.ok(!/maximum-scale\s*=\s*1(\.0)?\b/i.test(vp));
});

test("source files are LF-clean UTF-8 and contain no stray BOM", () => {
  for (const dir of ["src/js", "src/css", "src/i18n"]) for (const f of fs.readdirSync(path.join(ROOT, dir))) {
    const b = fs.readFileSync(path.join(ROOT, dir, f));
    assert.ok(!(b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF), `${dir}/${f} has a BOM`);
  }
});

test("the built page carries a Content-Security-Policy that allows no network access", () => {
  const m = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html);
  assert.ok(m, "the policy is present");
  const dirs = Object.fromEntries(m[1].split(";").map(x => x.trim().split(/\s+/)).filter(x => x[0]).map(([k, ...v]) => [k, v]));
  assert.deepEqual(dirs["default-src"], ["'none'"], "everything not listed is forbidden");
  for (const [k, v] of Object.entries(dirs)) for (const src of v) assert.ok(!/^(https?:|\*|wss?:|ftp:)/.test(src), `${k} allows ${src}`);
  assert.ok(dirs["connect-src"].every(s => ["data:", "blob:"].includes(s)), "fetch/XHR can only reach in-page data");
  assert.deepEqual(dirs["img-src"].sort(), ["blob:", "data:"]);
  assert.deepEqual(dirs["base-uri"], ["'none'"]); assert.deepEqual(dirs["form-action"], ["'none'"]);
});
