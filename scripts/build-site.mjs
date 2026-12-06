// Build the introduction page (GitHub Pages site):  site/ + dist/sanad.html + docs/manual.html + brand/ + fonts  →  dist/site/
//   dist/site/index.html   the introduction page (Arabic and English in one file; landing.js shows one)
//   dist/site/app.html     the application itself (the "live demo", a copy of dist/sanad.html)
//   dist/site/manual.html  the generated user manual
// Every text lives in site/content.json; the template only names the keys. Nothing is downloaded or inlined from the internet.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { ROOT } from "./i18n-scan.mjs";

const p = (...a) => path.join(ROOT, ...a);
const rd = f => fs.readFileSync(p(f), "utf8");
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const hasArabic = s => /[؀-ۿ]/.test(s);

/* ------------------------------------------------------------------ the example voucher in the hero
   The numbers are computed here, not typed, so the page can never show an invoice that does not add up. */
export const VOUCHER = { lines: [[40, 2450], [120, 18.5], [6, 1200]], vat: 15, serial: "PO-2026-0007" };
export function voucherTotals(v = VOUCHER) {
  const c = n => Math.round(n * 100) / 100;
  const amounts = v.lines.map(([q, price]) => c(q * price));
  const sub = c(amounts.reduce((a, b) => a + b, 0)), vat = c(sub * v.vat / 100);
  return { amounts, sub, vat, total: c(sub + vat) };
}
const money = n => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function formCount() {
  const ctx = vm.createContext({});
  vm.runInContext(rd("src/js/02-forms.js") + "\n;globalThis.__o = { n: ORDER.length };", ctx, { filename: "02-forms.js" });
  return ctx.__o.n;
}

function pngSize(file) {
  const b = fs.readFileSync(file);
  if (b.subarray(1, 4).toString() !== "PNG") throw new Error(file + " is not a PNG");
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

/** Check content.json against itself: both languages, the right script in each. Returns the content map. */
export function loadContent() {
  const raw = JSON.parse(rd("site/content.json")), out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k.startsWith("$")) continue;
    if (!v || typeof v.ar !== "string" || typeof v.en !== "string" || !v.ar.trim() || !v.en.trim()) throw new Error(`site/content.json "${k}": both "ar" and "en" are required`);
    if (!hasArabic(v.ar)) throw new Error(`site/content.json "${k}": the Arabic text has no Arabic letters`);
    if (hasArabic(v.en)) throw new Error(`site/content.json "${k}": the English text contains Arabic letters`);
    out[k] = v;
  }
  return out;
}

export function buildSite({ outDir = p("dist", "site"), appFile = p("dist", "sanad.html") } = {}) {
  if (!fs.existsSync(appFile)) throw new Error(`${path.relative(ROOT, appFile)} is missing — run "npm run build" first (the live demo is a copy of it)`);
  const content = loadContent(), used = new Set();
  const text = (k, L) => { const v = content[k]; if (!v) throw new Error(`site/index.template.html uses "${k}", which is not in site/content.json`); used.add(k); return v[L]; };
  const both = k => `<span class="l-ar" lang="ar">${esc(text(k, "ar"))}</span><span class="l-en" lang="en">${esc(text(k, "en"))}</span>`;

  const t = voucherTotals();
  const rows = VOUCHER.lines.map(([q, price], i) => `          <div class="v-row"><i class="bar-skel s${i + 1}"></i><span>${q}</span><span>${money(price)}</span><span>${money(t.amounts[i])}</span></div>`).join("\n");
  const sums = [
    `            <div><dt>${both("voucher.sub")}</dt><dd>${money(t.sub)}</dd></div>`,
    `            <div><dt>${both("voucher.vat")} ${VOUCHER.vat}%</dt><dd>${money(t.vat)}</dd></div>`,
    `            <div class="v-total"><dt>${both("voucher.total")}</dt><dd>${money(t.total)}</dd></div>`
  ].join("\n");
  const data = { rows, sums, "n.forms": String(formCount()), version: JSON.parse(rd("package.json")).version };

  const img = name => {
    const f = p("docs", "img", name + ".png");
    if (!fs.existsSync(f)) throw new Error(`docs/img/${name}.png is missing — run "npm run screenshots"`);
    const { w, h } = pngSize(f); return `src="img/${name}.png" width="${w}" height="${h}"`;
  };

  let html = rd("site/index.template.html").replace(/\r\n/g, "\n");
  html = html
    .replace(/\{\{@([\w.]+)\}\}/g, (_, k) => { if (!(k in data)) throw new Error(`unknown {{@${k}}} in the template`); return data[k]; })
    .replace(/\{\{t:([\w.]+)\}\}/g, (_, k) => both(k))
    .replace(/\{\{a:([\w.]+):(ar|en)\}\}/g, (_, k, L) => esc(text(k, L)))
    .replace(/\{\{img:([\w-]+)\}\}/g, (_, n) => img(n));
  const left = /\{\{[^}]*\}\}/.exec(html); if (left) throw new Error(`unresolved placeholder ${left[0]} in the template`);
  const unused = Object.keys(content).filter(k => !used.has(k));
  if (unused.length) throw new Error(`site/content.json has texts the page never uses: ${unused.join(", ")}`);

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(outDir, "img"), { recursive: true }); fs.mkdirSync(path.join(outDir, "fonts"), { recursive: true });
  const put = (name, data) => fs.writeFileSync(path.join(outDir, name), data);
  const copy = (from, to) => fs.copyFileSync(from, path.join(outDir, to));

  put("index.html", html);
  copy(p("site", "landing.css"), "landing.css"); copy(p("site", "landing.js"), "landing.js");
  copy(appFile, "app.html"); copy(p("docs", "manual.html"), "manual.html");
  for (const w of [400, 600, 700]) copy(p("assets", "fonts", `Cairo-${w}.ttf`), `fonts/Cairo-${w}.ttf`);
  for (const n of ["dashboard-ar", "dashboard-en", "form-ar", "form-en"]) copy(p("docs", "img", n + ".png"), `img/${n}.png`);
  copy(p("brand", "logo-mark.svg"), "img/logo-mark.svg"); copy(p("brand", "logo-mark-reversed.svg"), "img/logo-mark-reversed.svg");
  copy(p("brand", "png", "apple-touch-180.png"), "img/apple-touch-icon.png");
  copy(p("brand", "png", "social-preview-1280x640.png"), "img/social-preview.png");
  put(".nojekyll", "");                                   // GitHub Pages: serve the files as they are
  return { outDir, files: fs.readdirSync(outDir, { recursive: true }).length, bytes: Buffer.byteLength(html) };
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] || "")) {
  const r = buildSite();
  console.log(`built ${path.relative(ROOT, r.outDir)} — ${r.files} entries (index.html ${(r.bytes / 1024).toFixed(0)} KB)`);
}
