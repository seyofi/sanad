// The visual identity is code too: tokens, mark and assets must agree with the application.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./load.mjs";

const rd = f => fs.readFileSync(path.join(ROOT, f), "utf8");
const B = JSON.parse(rd("brand/brand.json"));
const css = rd("src/css/01-base.css");
const lum = h => { const n = parseInt(h.slice(1), 16), f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const png = f => { const b = fs.readFileSync(path.join(ROOT, f)); assert.equal(b.subarray(1, 4).toString(), "PNG", f); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; };

test("every brand colour is exactly the CSS variable the application uses", () => {
  for (const [name, c] of Object.entries(B.colors)) {
    const m = new RegExp("(?:^|[\\s{;])" + c.css + ":\\s*(#[0-9a-fA-F]{6})", "m").exec(css);
    assert.ok(m, `${name}: ${c.css} is defined in 01-base.css`);
    assert.equal(m[1].toUpperCase(), c.hex.toUpperCase(), `${name} (${c.css})`);
  }
});

test("the documented colour pairs reach WCAG AA (4.5:1) — and the guide quotes the real numbers", () => {
  const md = rd("brand/BRAND.md");
  for (const p of B.pairs) {
    const r = ratio(B.colors[p.fg].hex, B.colors[p.bg].hex);
    assert.ok(r >= 4.5, `${p.fg} on ${p.bg} = ${r.toFixed(2)}`);
  }
  for (const [fg, bg] of [["ink", "paper"], ["serialInk", "paper"], ["verified", "paper"], ["gray", "paper"]])
    assert.ok(md.includes(ratio(B.colors[fg].hex, B.colors[bg].hex).toFixed(1) + " : 1"), `BRAND.md quotes ${fg} on ${bg}`);
});

test("the mark uses the brand ink and serial colours, and is the single source for the app's favicon and header symbol", () => {
  const mark = rd("brand/logo-mark.svg");
  assert.ok(mark.toUpperCase().includes(B.colors.ink.hex.toUpperCase()) && mark.toUpperCase().includes(B.colors.serial.hex.toUpperCase()));
  assert.match(mark, /viewBox="0 0 64 64"/);
  const dist = rd("dist/sanad.html"), inner = mark.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>[\s\S]*$/, "").replace(/<title>[\s\S]*?<\/title>/, "").trim();
  assert.ok(dist.includes(`<symbol id="mark" viewBox="0 0 64 64">${inner}</symbol>`), "the in-page symbol is the brand mark");
  assert.ok(dist.includes('rel="icon" href="data:image/svg+xml,'), "the favicon is embedded");
  assert.ok(!dist.includes("{{MARK}}"));
});

test("lock-ups are outlined (no live text), accessible, and variants exist", () => {
  for (const f of ["logo-horizontal-en.svg", "logo-horizontal-ar.svg", "logo-mark-mono.svg", "logo-mark-reversed.svg"]) {
    const s = rd("brand/" + f);
    assert.match(s, /<title>/); assert.match(s, /role="img"/); assert.ok(!/<text\b/.test(s), `${f}: text is outlined`); assert.ok(!/NaN|undefined/.test(s), `${f}: no bad numbers`);
  }
  assert.ok(rd("brand/logo-horizontal-ar.svg").includes("<path d=\"M"), "Arabic wordmark paths");
});

test("PNG assets exist with the sizes the platforms require", () => {
  assert.deepEqual(png("brand/png/icon-512.png"), { w: 512, h: 512 });
  assert.deepEqual(png("brand/png/icon-192.png"), { w: 192, h: 192 });
  assert.deepEqual(png("brand/png/apple-touch-180.png"), { w: 180, h: 180 });
  assert.deepEqual(png("brand/png/favicon-32.png"), { w: 32, h: 32 });
  assert.deepEqual(png("brand/png/favicon-16.png"), { w: 16, h: 16 });
  assert.deepEqual(png("brand/png/social-preview-1280x640.png"), { w: 1280, h: 640 }, "GitHub social preview is 1280×640");
  assert.ok(png("brand/brand-board.png").w >= 1400);
});

test("every file the brand guide links to exists, and the guide covers colours, type and the mark in both languages", () => {
  const md = rd("brand/BRAND.md");
  for (const m of md.matchAll(/\]\(([^)#]+?)\)/g)) { if (/^https?:/.test(m[1])) continue; assert.ok(fs.existsSync(path.join(ROOT, "brand", m[1])), `BRAND.md links to ${m[1]}`); }
  for (const c of Object.values(B.colors)) assert.ok(md.toUpperCase().includes(c.hex.toUpperCase()), `guide lists ${c.hex}`);
  assert.match(md, /Cairo/); assert.match(md, /[\u0600-\u06FF]/); assert.match(md, /Clear space/);
});

test("the font the identity names is the one embedded in the application", () => {
  assert.equal(B.type.family, "Cairo");
  const dist = rd("dist/sanad.html");
  assert.ok(dist.includes('font-family:"Cairo"'));
  for (const w of [400, 600, 700]) assert.ok(fs.existsSync(path.join(ROOT, `assets/fonts/Cairo-${w}.ttf`)));
});
