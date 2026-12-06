// Accessibility basics checked in a real browser: names and labels, keyboard use, focus, contrast, touch-target size, motion, zoom.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { openApp, closeBrowser, openForm, openDrawer, SAMPLE, fillAll } from "./helpers.mjs";

after(closeBrowser);

/** In-page helper: WCAG contrast of every visible text element against its effective background. */
const CONTRAST = () => {
  const parse = c => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r, g, b, a }; };
  const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
  const lum = ({ r, g, b }) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = el => { const stack = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a === 1) break; } } let bg = { r: 255, g: 255, b: 255, a: 1 }; for (const c of stack.reverse()) bg = over(c, bg); return bg; };
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n; (n = walker.nextNode());) {
    if (!n.nodeValue.trim()) continue; const el = n.parentElement; if (!el || seen.has(el)) continue; seen.add(el);
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
    const cs = getComputedStyle(el); if (cs.visibility === "hidden" || cs.display === "none" || +cs.opacity === 0) continue;
    if (el.closest("dialog:not([open]), [hidden], script, style, #measure, .mhost")) continue;
    const fg0 = parse(cs.color); if (!fg0) continue; const bg = bgOf(el), fg = over(fg0, bg);
    const L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700, large = size >= 24 || (size >= 18.66 && bold);
    out.push({ text: n.nodeValue.trim().slice(0, 30), cls: (el.className && el.className.baseVal === undefined ? el.className : "") + "<" + el.tagName.toLowerCase(), ratio: +ratio.toFixed(2), need: large ? 3 : 4.5, size });
  }
  return out;
};
const lowContrast = async page => (await page.evaluate(`(${CONTRAST})()`)).filter(x => x.ratio < x.need);

test("the page declares its language and direction, and both follow the language switch", async () => {
  const { page, ctx } = await openApp();
  assert.deepEqual(await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir]), ["ar", "rtl"]);
  assert.ok((await page.title()).length > 3);
  await page.click("#btnLang");
  assert.deepEqual(await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir]), ["en", "ltr"]);
  assert.match(await page.title(), /Sanad/);
  await ctx.close();
});

test("every visible button, link and field has an accessible name (dashboard, form, settings)", async () => {
  for (const lang of ["ar", "en"]) {
    const { page, ctx } = await openApp({ lang });
    const names = () => page.evaluate(() => {
      const bad = [];
      for (const el of document.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=textbox]")) {
        const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
        if ((!r.width && !r.height) || cs.visibility === "hidden" || el.closest("[hidden], dialog:not([open])")) continue;
        const name = (el.getAttribute("aria-label") || el.getAttribute("title") || el.textContent || el.value || "").trim() || (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent.trim()) || el.closest("label")?.textContent.trim() || el.getAttribute("placeholder") || el.getAttribute("aria-labelledby");
        if (!name) bad.push(el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + "." + String(el.className).slice(0, 30));
      }
      return bad;
    });
    assert.deepEqual(await names(), [], `${lang}: dashboard`);
    await openForm(page, "PO"); await fillAll(page, SAMPLE.PO);
    assert.deepEqual(await names(), [], `${lang}: form`);
    await openDrawer(page); await page.click("#btnSet");
    assert.deepEqual(await names(), [], `${lang}: settings`);
    await ctx.close();
  }
});

test("document fields on the sheet are exposed as text boxes with a name", async () => {
  const { page, ctx } = await openApp({ lang: "en" });
  await openForm(page, "SVR");
  const bad = await page.$$eval("#pages [data-k]", els => els.filter(e => e.isContentEditable && !(e.getAttribute("aria-label") || e.getAttribute("role") || e.closest("label"))).map(e => e.dataset.k));
  assert.deepEqual(bad, []);
  assert.ok(await page.$$eval("#pages [data-k][role=textbox]", e => e.length) >= 1, "multi-line fields are role=textbox");
  await ctx.close();
});

test("images have alternative text (or are decorative)", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "MR");
  const bad = await page.$$eval("img", els => els.filter(i => !i.hasAttribute("alt")).map(i => i.src.slice(0, 40)));
  assert.deepEqual(bad, []);
  await ctx.close();
});

test("keyboard only: Tab reaches the main actions in a sensible order, and focus is always visible", async () => {
  const { page, ctx } = await openApp({ lang: "en" });
  await openForm(page, "MR");
  await page.locator("body").click({ position: { x: 2, y: 2 } });
  const seen = [], visible = [];
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const f = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e); const ring = (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== "none" || e.matches(".opt:focus-visible, [contenteditable]:focus-visible"); return { id: e.id, tag: e.tagName, ring, k: e.dataset && e.dataset.k }; });
    if (f) { seen.push(f.id || f.k || f.tag); if (!f.ring) visible.push(f.id || f.k || f.tag); }
  }
  for (const id of ["btnSave", "btnPrint", "btnExport", "btnHelp"]) assert.ok(seen.includes(id), `Tab reaches #${id}: ${seen.join(" ")}`);
  assert.deepEqual(visible, [], "every focused element shows a focus indicator");
  await ctx.close();
});

test("dialogs: focus moves into the dialog, Escape closes it, and the page behind is not reachable by Tab", async () => {
  const { page, ctx } = await openApp({ lang: "en" });
  await openDrawer(page); await page.click("#btnSet");
  await page.waitForSelector("#dlgSet[open]");
  assert.equal(await page.evaluate(() => !!document.activeElement.closest("#dlgSet")), true, "focus is inside the dialog");
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    // inside the dialog, or handed to the browser's own toolbar (activeElement = body) — never to the page behind it
    assert.equal(await page.evaluate(() => { const e = document.activeElement; return e === document.body || !!e.closest("#dlgSet"); }), true, "focus never reaches the page behind the dialog");
  }
  await page.keyboard.press("Escape");
  await page.waitForSelector("#dlgSet:not([open])", { state: "attached" });
  await ctx.close();
});

test("text contrast meets WCAG AA (4.5:1, or 3:1 for large text) on the dashboard, a form and the manual", async () => {
  for (const lang of ["ar", "en"]) {
    const { page, ctx } = await openApp({ lang });
    const dash = await lowContrast(page);
    assert.deepEqual(dash, [], `${lang}: dashboard`);
    await openForm(page, "PO"); await fillAll(page, SAMPLE.PO);
    // the printed sheet is black on white; the app chrome around it is what is checked
    const form = (await lowContrast(page)).filter(x => !/sheet|pg-|lab|val/.test(x.cls));
    assert.deepEqual(form, [], `${lang}: form screen`);
    await page.click("#btnHelp"); await page.waitForSelector("#dlgHelp[open]");
    assert.deepEqual(await lowContrast(page), [], `${lang}: manual`);
    await ctx.close();
  }
});

test("touch targets on a phone are at least 24×24 CSS px (WCAG 2.2) for buttons and tabs", async () => {
  const { page, ctx } = await openApp({ width: 375, height: 800, touch: true, mobile: true, lang: "en" });
  const small = () => page.evaluate(() => [...document.querySelectorAll("button, [role=tab], a[href], select, input:not([type=hidden])")].filter(e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && !e.closest("[hidden], dialog:not([open])") && (r.width < 24 || r.height < 24); }).map(e => `${e.tagName}#${e.id}.${String(e.className).slice(0, 20)} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`));
  assert.deepEqual(await small(), [], "dashboard");
  await openForm(page, "MR");
  assert.deepEqual(await small(), [], "form");
  await ctx.close();
});

test("the browser's own zoom and text scaling are not blocked (no user-scalable=no)", async () => {
  const { page, ctx } = await openApp({ touch: true, mobile: true, width: 390, height: 800 });
  const vp = await page.evaluate(() => document.querySelector('meta[name="viewport"]').content);
  assert.ok(!/user-scalable\s*=\s*(no|0)/i.test(vp) && !/maximum-scale\s*=\s*1(\.0)?\b/i.test(vp), vp);
  await ctx.close();
});

test("reduced motion: animations and transitions are switched off when the user asks for it", async () => {
  const { page, ctx } = await openApp();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const t = await page.evaluate(() => { const s = getComputedStyle(document.querySelector("#btnSave")); return { d: s.transitionDuration, a: s.animationDuration }; });
  for (const v of [t.d, t.a]) assert.ok(v.split(",").every(x => parseFloat(x) <= 0.001 || x.trim() === "0s"), JSON.stringify(t));
  await ctx.close();
});
