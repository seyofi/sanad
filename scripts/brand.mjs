// Generates the brand assets from brand/brand.json + brand/logo-mark.svg:
//   brand/logo-mark-mono.svg · logo-mark-reversed.svg · logo-horizontal-{en,ar}.svg (text converted to outlines)
//   brand/png/*  (icons, Apple touch icon, social preview)   brand/brand-board.html + brand-board.png
// Usage: npm run brand      (needs the dev dependencies: opentype.js, playwright-core + Edge)
import fs from "node:fs";
import path from "node:path";
import opentype from "opentype.js";
import { chromium } from "playwright-core";
import { ROOT } from "./i18n-scan.mjs";

const p = (...a) => path.join(ROOT, ...a);
const B = JSON.parse(fs.readFileSync(p("brand/brand.json"), "utf8"));
const C = Object.fromEntries(Object.entries(B.colors).map(([k, v]) => [k, v.hex]));
const font = w => { const b = fs.readFileSync(p("assets/fonts", `Cairo-${w}.ttf`)); return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const F700 = font(700), F400 = font(400);

/* ---------- the mark in its variants ---------- */
const glyph = (stroke, dx = 0) => `<g fill="none" stroke="${stroke}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" transform="translate(${dx} -2)"><path d="M47 33v-7M35 33v-10M23 33v-7"/><path d="M52 33H12c0 10 8 16 22 16h11"/></g>`;
const mark = ({ tile = C.ink, stroke = "#fff", dot = C.serial, rx = B.radius.tile, bare = false } = {}) =>
  `${bare ? "" : `<rect width="64" height="64" rx="${rx}" fill="${tile}"/>`}${glyph(stroke)}<circle cx="50" cy="14" r="5" fill="${dot}"/>`;
const svg = (w, h, vb, inner, title) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${w}" height="${h}" role="img" aria-label="${title}">\n  <title>${title}</title>\n  ${inner}\n</svg>\n`;
const write = (f, s) => { fs.mkdirSync(path.dirname(p(f)), { recursive: true }); fs.writeFileSync(p(f), s); };

write("brand/logo-mark-mono.svg", svg(64, 64, "0 0 64 64", mark({ tile: C.ink, stroke: "#fff", dot: "#fff" }), "Sanad · سند (one colour)"));
write("brand/logo-mark-reversed.svg", svg(64, 64, "0 0 64 64", mark({ tile: "#fff", stroke: C.ink, dot: C.serial }), "Sanad · سند (reversed)"));

/* ---------- text → outlines ---------- */
const r2 = n => +n.toFixed(2);
/** SVG path data from opentype commands (opentype.js's own toPathData emits NaN for some glyphs). */
const toD = cmds => cmds.map(c => c.type === "M" ? `M${r2(c.x)} ${r2(c.y)}` : c.type === "L" ? `L${r2(c.x)} ${r2(c.y)}` : c.type === "Q" ? `Q${r2(c.x1)} ${r2(c.y1)} ${r2(c.x)} ${r2(c.y)}` : c.type === "C" ? `C${r2(c.x1)} ${r2(c.y1)} ${r2(c.x2)} ${r2(c.y2)} ${r2(c.x)} ${r2(c.y)}` : "Z").join("");
function textPath(f, text, size, x, y, fill, opts = {}) {
  const w = f.getAdvanceWidth(text, size, opts);
  const d = toD(f.getPath(text, x, y, size, opts).commands);
  if (/NaN|undefined/.test(d)) throw new Error("bad outline for: " + text);
  return { w, el: `<path d="${d}" fill="${fill}"/>` };
}
/** Horizontal lock-up: mark + name + tagline. rtl puts the mark on the right and right-aligns the text. */
function lockup(lang) {
  const rtl = lang === "ar", name = rtl ? B.name.ar : B.name.en, tag = B.tagline[lang];
  const size = rtl ? 60 : 50, tsize = 14, m = 72, gap = 18, pad = 10;
  const nameO = textPath(F700, name, size, 0, 0, C.inkDeep, rtl ? { script: "arab", language: "ARA " } : {});
  const tagO = textPath(F400, tag, tsize, 0, 0, C.gray, rtl ? { script: "arab", language: "ARA " } : {});
  const tw = Math.max(nameO.w, tagO.w), W = Math.ceil(pad * 2 + m + gap + tw), H = 96;
  const nameY = rtl ? 58 : 56, tagY = 80;
  const markEl = (x) => `<g transform="translate(${x} ${(H - m) / 2}) scale(${m / 64})">${mark()}</g>`;
  let inner;
  if (rtl) {
    const mx = W - pad - m, right = mx - gap;
    const n = textPath(F700, name, size, right - nameO.w, nameY, C.inkDeep, { script: "arab", language: "ARA " });
    const t = textPath(F400, tag, tsize, right - tagO.w, tagY, C.gray, { script: "arab", language: "ARA " });
    inner = markEl(mx) + n.el + t.el;
  } else {
    const x0 = pad + m + gap;
    inner = markEl(pad) + textPath(F700, name, size, x0, nameY, C.inkDeep).el + textPath(F400, tag, tsize, x0, tagY, C.gray).el;
  }
  return { W, H, svg: svg(W, H, `0 0 ${W} ${H}`, inner, `${B.name.en} · ${B.name.ar}`) };
}
for (const L of ["en", "ar"]) write(`brand/logo-horizontal-${L}.svg`, lockup(L).svg);

/* ---------- PNGs, social preview, board ---------- */
const fontCss = (rel) => [400, 600, 700].map(w => `@font-face{font-family:"Cairo";font-weight:${w};src:url(${rel}/Cairo-${w}.ttf)}`).join("");
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "msedge", headless: true });
async function shotHtml(html, out, { w, h, scale = 1, transparent = false, full = false }) {
  const tmp = p("brand", `_tmp-${process.pid}.html`); fs.writeFileSync(tmp, html);
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  await page.goto("file:///" + tmp.replace(/\\/g, "/")); await page.evaluate(() => document.fonts.ready);
  fs.mkdirSync(path.dirname(p(out)), { recursive: true });
  await page.screenshot(full ? { path: p(out), fullPage: true } : { path: p(out), omitBackground: transparent, clip: { x: 0, y: 0, width: w, height: h } });
  await page.close(); fs.unlinkSync(tmp);
}
const iconHtml = (size, { square = false } = {}) => `<body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">${mark({ rx: square ? 0 : B.radius.tile })}</svg></body>`;
for (const s of [16, 32, 192, 512]) await shotHtml(iconHtml(s), `brand/png/${s === 16 || s === 32 ? "favicon-" : "icon-"}${s}.png`, { w: s, h: s, transparent: true });
await shotHtml(iconHtml(180, { square: true }), "brand/png/apple-touch-180.png", { w: 180, h: 180 });

await shotHtml(`<style>${fontCss("../assets/fonts")}html,body{margin:0}body{width:1280px;height:640px;background:${C.inkDeep};color:#fff;font-family:Cairo;display:flex;align-items:center;gap:56px;padding:0 90px;box-sizing:border-box;position:relative;overflow:hidden}
.m{width:260px;height:260px;flex:none}h1{margin:0;font-size:150px;line-height:1;font-weight:700}h2{margin:10px 0 0;font-size:40px;font-weight:600;color:#c9cdf0}p{margin:26px 0 0;font-size:27px;color:#aeb4e0;font-weight:400}
.dot{position:absolute;right:96px;top:64px;width:84px;height:84px;border-radius:50%;background:${C.serial}}h1 .ar{margin-left:30px;padding-left:30px;border-left:3px solid #3b45a8;display:inline-block}
.chips{display:flex;gap:12px;margin-top:30px}.chips span{border:2px solid #4a54b8;border-radius:30px;padding:4px 18px;font-size:22px;color:#e8eaf8}</style>
<body><div class="dot"></div><svg class="m" viewBox="0 0 64 64">${mark()}</svg><div><h1><span>Sanad</span><span class="ar" dir="rtl">سند</span></h1><h2>${B.tagline.en}</h2><p dir="rtl" style="text-align:left">${B.tagline.ar}</p>
<div class="chips"><span>PDF · Word · Excel</span><span>عربي · English</span><span>Offline · بلا إنترنت</span></div></div></body>`, "brand/png/social-preview-1280x640.png", { w: 1280, h: 640 });

const sw = Object.entries(B.colors).map(([k, v]) => `<div class="sw"><i style="background:${v.hex}"></i><b>${k}</b><code>${v.hex}</code><small>${v.css}</small></div>`).join("");
const board = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sanad — brand board</title><style>${fontCss("../assets/fonts")}
*{box-sizing:border-box}body{margin:0;font-family:Cairo,sans-serif;background:${C.paper};color:${C.inkDeep};width:1400px;padding:48px}
h1{margin:0;font-size:44px}h1 small{font-size:20px;font-weight:400;color:${C.gray};margin-inline-start:12px}h3{margin:34px 0 12px;font-size:15px;color:${C.gray};letter-spacing:.02em}
.row{display:flex;gap:18px;flex-wrap:wrap}.card{background:#fff;border:1px solid #d3d9e6;border-radius:14px;padding:22px;display:flex;align-items:center;justify-content:center}
.sw{width:150px;background:#fff;border:1px solid #d3d9e6;border-radius:12px;overflow:hidden;display:flex;flex-direction:column}.sw i{height:72px}.sw b{padding:8px 10px 0;font-size:15px}.sw code{padding:0 10px;font-size:13px}.sw small{padding:0 10px 10px;color:${C.gray};font-size:12px}
.dark{background:${C.inkDeep}}.type{font-size:46px;font-weight:700}.type.r{font-weight:400}.ui{display:flex;gap:10px;align-items:center}
.btn{background:${C.ink};color:#fff;border-radius:10px;padding:9px 22px;font-weight:600}.btn.o{background:#fff;color:${C.ink};border:2px solid ${C.ink}}.tag{background:#eaf6f1;color:${C.verified};border-radius:20px;padding:4px 14px;font-weight:600}.no{color:${C.serialInk};font-weight:700;direction:ltr}
</style></head><body>
<h1>Sanad · سند <small>${B.tagline.en} — ${B.tagline.ar}</small></h1>
<h3>MARK · العلامة</h3><div class="row"><div class="card"><img src="logo-mark.svg" width="150"></div><div class="card"><img src="logo-mark-mono.svg" width="150"></div><div class="card"><img src="logo-mark-reversed.svg" width="150"></div><div class="card dark"><img src="logo-mark.svg" width="150"></div>
<div class="card" style="gap:22px;align-items:flex-end"><img src="logo-mark.svg" width="64"><img src="logo-mark.svg" width="32"><img src="logo-mark.svg" width="16"></div></div>
<h3>LOCK-UPS · الشعار</h3><div class="row"><div class="card"><img src="logo-horizontal-en.svg" height="96"></div><div class="card"><img src="logo-horizontal-ar.svg" height="96"></div></div>
<h3>COLOUR · اللون</h3><div class="row">${sw}</div>
<h3>TYPE · الخط — CAIRO 400 / 600 / 700</h3><div class="row"><div class="card" style="flex:1;flex-direction:column;align-items:flex-start;gap:6px"><div class="type">Procurement forms &amp; site visits</div><div class="type r" dir="rtl" style="width:100%">نماذج المشتريات وزيارات المواقع</div><div style="font-size:22px;direction:ltr">MR-2026-0001 · PO-2026-0007 · SVR-2026-0013</div></div></div>
<h3>UI · الواجهة</h3><div class="row"><div class="card ui"><span class="btn">Save · حفظ</span><span class="btn o">Export · تصدير</span><span class="tag">Saved ✓ · تم الحفظ</span><span class="no">PO-2026-0007</span></div></div>
</body></html>`;
write("brand/brand-board.html", board);
await shotHtml(board, "brand/brand-board.png", { w: 1400, h: 900, full: true });
await browser.close();
console.log("brand: wrote marks, lock-ups, png/*, brand-board.html/.png");
