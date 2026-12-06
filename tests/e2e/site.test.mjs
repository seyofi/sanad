// The introduction page (dist/site) in a real browser, served over http the way GitHub Pages serves it:
// both languages and directions, phone/tablet/desktop layouts, the policy actually enforced, the call-to-action reaching the live demo.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { browser, closeBrowser, skipSetup, SHOTS, ROOT } from "./helpers.mjs";
import { serve } from "../../scripts/serve-site.mjs";

let server;
before(async () => {
  assert.ok(fs.existsSync(path.join(ROOT, "dist", "site", "index.html")), "run `npm run build` first");
  server = await serve(path.join(ROOT, "dist", "site"));
});
after(async () => { await server.close(); await closeBrowser(); });

/** Open the page like a visitor: a fresh profile with the browser's own language. */
async function visit({ lang, search = "", width = 1280, height = 860, reducedMotion = "reduce", locale } = {}) {
  const b = await browser();
  const ctx = await b.newContext({ viewport: { width, height }, locale: locale || (lang === "en" ? "en-US" : "ar-SA"), reducedMotion, hasTouch: width < 700, isMobile: width < 700 });
  const page = await ctx.newPage();
  const problems = [], origins = new Set();
  await page.addInitScript(() => { window.__csp = []; document.addEventListener("securitypolicyviolation", e => window.__csp.push(e.violatedDirective + " " + e.blockedURI)); });
  page.on("pageerror", e => problems.push("pageerror: " + e.message));
  page.on("console", m => { if (["error", "warning"].includes(m.type())) problems.push(m.type() + ": " + m.text()); });
  page.on("requestfailed", r => problems.push("failed: " + r.url()));
  page.on("response", r => { if (r.status() >= 400) problems.push(r.status() + " " + r.url()); });
  page.on("request", r => origins.add(new URL(r.url()).origin));
  await page.goto(server.url + search);
  await page.waitForLoadState("load");
  return { page, ctx, problems, origins };
}
const shot = (page, name) => { fs.mkdirSync(SHOTS, { recursive: true }); return page.screenshot({ path: path.join(SHOTS, name + ".png"), fullPage: true }); };
const lazyAll = async page => { await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise(r => setTimeout(r, 40)); } scrollTo(0, 0); }); await page.waitForTimeout(300); };

test("the browser's language picks Arabic/RTL or English/LTR, and only that language is visible", async () => {
  for (const [lang, dir, h1] of [["ar", "rtl", "مستندات المشتريات وزيارات المواقع، في ملف واحد"], ["en", "ltr", "Procurement paperwork and site visits, in one file"]]) {
    const { page, ctx } = await visit({ lang });
    assert.equal(await page.evaluate(() => document.documentElement.lang), lang);
    assert.equal(await page.evaluate(() => document.documentElement.dir), dir);
    assert.equal((await page.locator("h1").innerText()).trim(), h1);
    const other = lang === "ar" ? ".l-en" : ".l-ar";
    assert.equal(await page.locator(other).first().isVisible(), false, "the other language is hidden");
    assert.ok((await page.title()).includes(lang === "ar" ? "سند" : "Sanad —"), "the tab title follows the language: " + await page.title());
    await ctx.close();
  }
});

test("the language switch works, is remembered, and the address can force a language", async () => {
  const { page, ctx } = await visit({ lang: "ar" });
  await page.click('[data-set-lang="en"]');
  assert.equal(await page.evaluate(() => document.documentElement.dir), "ltr");
  assert.equal(await page.getAttribute('[data-set-lang="en"]', "aria-pressed"), "true");
  assert.equal(await page.getAttribute('[data-set-lang="ar"]', "aria-pressed"), "false");
  await page.reload(); assert.equal(await page.evaluate(() => document.documentElement.lang), "en", "the choice survives a reload");
  await page.goto(server.url + "?lang=ar"); assert.equal(await page.evaluate(() => document.documentElement.lang), "ar", "?lang=ar wins over the saved choice");
  await page.click('[data-set-lang="en"]'); await page.click('[data-set-lang="ar"]');
  assert.equal(await page.evaluate(() => document.documentElement.dir), "rtl");
  await ctx.close();
});

test("nothing leaves the page: one origin, no failed or blocked request, no console error, the brand font loads (both languages)", async () => {
  for (const lang of ["ar", "en"]) {
    const { page, ctx, problems, origins } = await visit({ lang });
    await lazyAll(page);
    assert.deepEqual([...origins], [new URL(server.url).origin], "requests only to the page's own origin");
    assert.deepEqual(problems, []);
    assert.deepEqual(await page.evaluate(() => window.__csp), [], "the Content-Security-Policy blocked nothing");
    assert.ok(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('700 16px Cairo') && document.fonts.check('400 16px Cairo'); }), "Cairo is loaded from the site");
    await ctx.close();
  }
});

test("the policy is really enforced: injected inline script and a foreign image are blocked", async () => {
  const { page, ctx } = await visit({ lang: "en" });
  const r = await page.evaluate(async () => {
    window.__ran = false;
    const s = document.createElement("script"); s.textContent = "window.__ran = true"; document.body.appendChild(s);
    const img = new Image(); img.src = "https://example.invalid/x.png"; document.body.appendChild(img);
    await new Promise(r => setTimeout(r, 300));
    return { ran: window.__ran, csp: window.__csp.map(x => x.split(" ")[0]) };
  });
  assert.equal(r.ran, false, "inline script did not run");
  assert.ok(r.csp.some(x => x.startsWith("script-src")) && r.csp.some(x => x.startsWith("img-src")), "the browser reported both violations: " + r.csp);
  await ctx.close();
});

for (const [name, width, height] of [["phone", 375, 812], ["tablet", 768, 1024], ["desktop", 1280, 860], ["wide", 1920, 1000]])
  test(`${name} (${width}px): no sideways scrolling, every section is there, in Arabic and English`, async () => {
    for (const lang of ["ar", "en"]) {
      const { page, ctx, problems } = await visit({ lang, width, height });
      await lazyAll(page);
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, sections: [...document.querySelectorAll("main section")].map(s => s.id), rows: [...document.querySelectorAll(".row")].filter(r => r.getBoundingClientRect().height > 0).length, steps: [...document.querySelectorAll(".step")].filter(r => r.getBoundingClientRect().height > 0).length }));
      // compare with the width we asked for, not innerWidth: a phone browser widens its viewport to fit overflowing content, which would hide the very bug
      assert.ok(m.sw <= width && m.iw <= width, `${lang}: no horizontal overflow (page ${m.sw}px, viewport ${m.iw}px, device ${width}px)`);
      assert.deepEqual(m.sections, ["top", "flow", "features", "screens", "good", "start"]);
      assert.equal(m.rows, 12, "all 12 feature rows are visible"); assert.equal(m.steps, 4);
      assert.ok(await page.evaluate(() => [...document.querySelectorAll(".shot img")].filter(i => i.getBoundingClientRect().height > 0).every(i => i.complete && i.naturalWidth > 0)), "the visible screenshots loaded");
      assert.deepEqual(problems, []);
      await shot(page, `site-${lang}-${width}`);
      await ctx.close();
    }
  });

test("the paper trail reads in the language's direction: right-to-left in Arabic, left-to-right in English; stacked on a phone", async () => {
  const x = async (page, t) => page.evaluate(t => { const b = [...document.querySelectorAll(".badge")].find(e => e.textContent === t).getBoundingClientRect(); return { x: b.left, y: b.top }; }, t);
  for (const lang of ["ar", "en"]) {
    const { page, ctx } = await visit({ lang });
    const mr = await x(page, "MR"), pay = await x(page, "PAY");
    assert.ok(lang === "ar" ? mr.x > pay.x : mr.x < pay.x, `${lang}: the first stage starts on the reading side`);
    assert.ok(Math.abs(mr.y - pay.y) < 2, "one row on a desktop");
    await ctx.close();
  }
  const { page, ctx } = await visit({ lang: "ar", width: 375, height: 812 });
  const ys = []; for (const t of ["MR", "PO", "GRN", "PAY"]) ys.push((await x(page, t)).y);
  assert.ok(ys.every((y, i) => i === 0 || y > ys[i - 1] + 40), "stacked top to bottom on a phone: " + ys);
  await ctx.close();
});

test("the stamp lands once; with reduced motion there is no animation", async () => {
  const motion = await visit({ lang: "en", reducedMotion: "no-preference" });
  assert.equal(await motion.page.evaluate(() => getComputedStyle(document.querySelector(".stamp")).animationName), "land");
  await motion.page.waitForTimeout(1700);
  assert.ok(+await motion.page.evaluate(() => getComputedStyle(document.querySelector(".stamp")).opacity) > 0.8, "the stamp is visible at the end");
  await motion.ctx.close();
  const calm = await visit({ lang: "en", reducedMotion: "reduce" });
  assert.equal(await calm.page.evaluate(() => getComputedStyle(document.querySelector(".stamp")).animationName), "none");
  await calm.ctx.close();
});

test("keyboard: the first Tab reaches 'skip to content', buttons have names, focus is visible", async () => {
  const { page, ctx } = await visit({ lang: "en" });
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.className), "skip");
  assert.ok(await page.evaluate(() => document.activeElement.getBoundingClientRect().top >= 0), "the skip link appears on focus");
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => location.hash), "#main");
  const unnamed = await page.evaluate(() => [...document.querySelectorAll("a, button")].filter(e => e.getBoundingClientRect().width > 0 && !(e.textContent.trim() || e.getAttribute("aria-label"))).map(e => e.outerHTML.slice(0, 80)));
  assert.deepEqual(unnamed, [], "every visible link and button has a name");
  await page.focus(".btn-primary");
  assert.match(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), /solid/, "focus outline is drawn");
  await ctx.close();
});

test("the call to action opens the live demo (the real application), and the manual opens too", async () => {
  const { page, ctx, problems } = await visit({ lang: "en" });
  await Promise.all([page.waitForURL(/\/app\.html$/), page.click("header .btn-small")]);
  await skipSetup(page);                                   // the first-run wizard of an empty system, then the app is ready
  assert.ok(await page.evaluate(() => typeof FORMS === "object" && Object.keys(FORMS).length === 7), "the application runs with its seven forms");
  assert.deepEqual(problems.filter(p => !/favicon/.test(p)), []);
  await page.goto(server.url + "manual.html");
  assert.ok((await page.locator("h1, h2").first().innerText()).length > 3 && (await page.locator("body").innerText()).length > 5000, "the manual has content");
  await ctx.close();
});
