// Zoom and small screens: buttons, Ctrl+wheel / trackpad pinch, real two-finger touch pinch (CDP), double-tap, phone layout.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { openApp, closeBrowser, openForm, openDrawer, fillAll, shot, SAMPLE } from "./helpers.mjs";

after(closeBrowser);

const zoom = page => page.evaluate(() => ZOOM.s);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

/** Real touch input through the DevTools protocol (what a phone sends), not synthetic JS events. */
async function touch(page, ctx) {
  const cdp = await ctx.newCDPSession(page);
  const send = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: i + 1, radiusX: 2, radiusY: 2, force: 1 })) });
  return {
    async pinch(cx, cy, from, to, steps = 8) {
      await send("touchStart", [{ x: cx - from / 2, y: cy }, { x: cx + from / 2, y: cy }]);
      for (let i = 1; i <= steps; i++) { const d = from + (to - from) * i / steps; await send("touchMove", [{ x: cx - d / 2, y: cy }, { x: cx + d / 2, y: cy }]); }
      await send("touchEnd", []);
    },
    async tap(x, y) { await send("touchStart", [{ x, y }]); await send("touchEnd", []); }
  };
}
/** Page-space coordinate (unscaled units) under a screen point. */
const contentAt = (page, x, y) => page.evaluate(([x, y]) => { const r = document.querySelector("#zw").getBoundingClientRect(); return { u: (x - r.left) / ZOOM.s, v: (y - r.top) / ZOOM.s }; }, [x, y]);

test("zoom buttons: in, out, and 'fit' restore; the label shows the percentage; limits are respected", async () => {
  const { page, ctx, errors } = await openApp();
  await openForm(page, "MR");
  await page.click("#zFit");
  const fit = await zoom(page);
  await page.click("#zIn"); const a = await zoom(page); near(a, fit * 1.15, 0.01, "zoom in ×1.15");
  await page.click("#zIn"); await page.click("#zIn");
  assert.ok(await zoom(page) > a);
  await page.click("#zOut"); await page.click("#zOut"); await page.click("#zOut"); await page.click("#zOut");
  assert.ok(await zoom(page) < a);
  assert.equal(await page.innerText("#zFit"), Math.round(await zoom(page) * 100) + "%", "the label shows the zoom");
  await page.click("#zFit"); near(await zoom(page), fit, 0.001, "fit restores");
  for (let i = 0; i < 40; i++) await page.click("#zIn");
  assert.equal(await zoom(page), 4, "upper limit 400 %");
  for (let i = 0; i < 80; i++) await page.click("#zOut");
  assert.equal(await zoom(page), 0.25, "lower limit 25 %");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("Ctrl+wheel (and a laptop trackpad pinch) zooms around the pointer; a plain wheel only scrolls", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "MR"); await page.click("#zFit");
  const s0 = await zoom(page);
  const box = await page.locator("#stage").boundingBox(), px = box.x + box.width / 2, py = box.y + 200;
  await page.mouse.move(px, py); await page.mouse.wheel(0, 300);
  await page.waitForFunction(() => { const s = document.querySelector("#stage"), t = s.scrollTop; window.__st = window.__st === t ? (window.__stN = (window.__stN || 0) + 1) && t : (window.__stN = 0, t); return window.__stN >= 6; }, null, { polling: 30 });   // let the wheel's smooth scrolling finish
  near(await zoom(page), s0, 0.0001, "a plain wheel does not zoom");
  const before = await contentAt(page, px, py);
  // a trackpad pinch arrives as wheel events with ctrlKey set
  await page.evaluate(([x, y]) => { for (let i = 0; i < 6; i++) document.querySelector("#stage").dispatchEvent(new WheelEvent("wheel", { deltaY: -40, ctrlKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true })); }, [px, py]);
  const s1 = await zoom(page); assert.ok(s1 > s0 * 1.3, `zoomed in (${s0} → ${s1})`);
  const after = await contentAt(page, px, py);
  near(after.u, before.u, 2, "the point under the pointer stays under it (x)"); near(after.v, before.v, 2, "… and y");
  await page.evaluate(([x, y]) => { for (let i = 0; i < 12; i++) document.querySelector("#stage").dispatchEvent(new WheelEvent("wheel", { deltaY: 40, ctrlKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true })); }, [px, py]);
  assert.ok(await zoom(page) < s1, "zoomed out again");
  await ctx.close();
});

test("two-finger pinch on a touch screen zooms in and out, anchored under the fingers", async () => {
  const { page, ctx, errors } = await openApp({ touch: true, width: 820, height: 900 });
  await openForm(page, "MR"); await page.click("#zFit");
  const T = await touch(page, ctx);
  const s0 = await zoom(page);
  const box = await page.locator("#stage").boundingBox(), cx = box.x + box.width / 2, cy = box.y + 300;
  const anchor = await contentAt(page, cx, cy);
  await T.pinch(cx, cy, 80, 240);
  const s1 = await zoom(page);
  assert.ok(s1 > s0 * 2, `pinch out zooms in (${s0.toFixed(2)} → ${s1.toFixed(2)}, ≈ ×3)`);
  const now = await contentAt(page, cx, cy);
  near(now.u, anchor.u, 6, "content stays under the fingers (x)"); near(now.v, anchor.v, 6, "… (y)");
  await T.pinch(cx, cy, 240, 60);
  const s2 = await zoom(page);
  assert.ok(s2 < s1 / 2, `pinch in zooms out (${s1.toFixed(2)} → ${s2.toFixed(2)})`);
  await T.pinch(cx, cy, 20, 600, 12); assert.ok(await zoom(page) <= 4, "pinch is clamped to 400 %");
  await T.pinch(cx, cy, 600, 20, 12); assert.ok(await zoom(page) >= 0.25, "… and to 25 %");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("double-tap zooms into the tapped spot, and double-tap again returns to fit", async () => {
  const { page, ctx } = await openApp({ touch: true, width: 820, height: 900 });
  await openForm(page, "MR"); await page.click("#zFit");
  const fit = await zoom(page), T = await touch(page, ctx);
  const box = await page.locator("#stage").boundingBox(), x = box.x + box.width / 2, y = box.y + 60;   // the sheet header: not an input
  await T.tap(x, y); await T.tap(x, y);
  const zoomed = await zoom(page);
  assert.ok(zoomed >= 1.6 && zoomed > fit, `double-tap zoomed in (${fit.toFixed(2)} → ${zoomed.toFixed(2)})`);
  await T.tap(x, y); await T.tap(x, y);
  near(await zoom(page), fit, 0.02, "double-tap again returns to fit");
  await ctx.close();
});

test("double-tap on a form field does not zoom (it is for editing)", async () => {
  const { page, ctx } = await openApp({ touch: true, width: 820, height: 900 });
  await openForm(page, "MR"); await page.click("#zFit");
  const fit = await zoom(page), T = await touch(page, ctx);
  const b = await page.locator('#pages [data-k="project"]').first().boundingBox();
  await T.tap(b.x + b.width / 2, b.y + b.height / 2); await T.tap(b.x + b.width / 2, b.y + b.height / 2);
  near(await zoom(page), fit, 0.001, "no zoom on an editable field");
  await ctx.close();
});

test("the chosen zoom survives editing, adding sheets and re-layout; 'fit' follows window resizes", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, SAMPLE.SVR);
  await page.click("#zFit"); for (let i = 0; i < 3; i++) await page.click("#zIn");
  const s = await zoom(page);
  await page.evaluate(async () => { for (let i = 0; i < 30; i++) cur.data[`findings.${i}.observation`] = "Obs " + i; setDirty(true); await layoutForm(true); });
  near(await zoom(page), s, 0.0001, "zoom is not reset by a re-layout");
  await page.click("#zFit");
  await page.setViewportSize({ width: 700, height: 800 });
  await page.waitForFunction(() => ZOOM.s < 0.95, null, { polling: 100 });
  const narrow = await zoom(page);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.waitForFunction(n => ZOOM.s > n, narrow, { polling: 100 });
  assert.ok(await zoom(page) <= 1, "fit never enlarges beyond 100 %");
  await ctx.close();
});

test("phone: the sheet fits the screen width, nothing scrolls sideways, the menu is a drawer", async () => {
  const { page, ctx, errors } = await openApp({ width: 375, height: 812, touch: true, mobile: true, dpr: 2 });
  assert.equal(await page.locator(".side.open").count(), 0, "the drawer starts closed");
  await openForm(page, "MR");
  await page.waitForSelector("#pages .sheet");
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, s: ZOOM.s, sheetW: document.querySelector("#pages .sheet").getBoundingClientRect().width, menu: getComputedStyle(document.querySelector("#btnMenu")).display }));
  assert.ok(m.sw <= m.iw + 1, `no horizontal page scroll (${m.sw} ≤ ${m.iw})`);
  assert.ok(m.sheetW <= m.iw, `the sheet fits the screen (${m.sheetW.toFixed(0)} ≤ ${m.iw})`);
  assert.ok(m.s < 0.5, "the A4 sheet is scaled down to fit a phone");
  assert.notEqual(m.menu, "none", "the menu button is shown");
  await shot(page, "mobile-form");
  // the drawer opens and closes
  await openDrawer(page);
  const side = await page.locator(".side").boundingBox();
  assert.ok(side.x >= -1 && side.x + side.width <= 376, "the drawer is on screen");
  await page.locator(".shade.on").click({ position: { x: 4, y: 400 }, force: true });
  await page.waitForFunction(() => !document.querySelector(".side.open"), null, { polling: 100 });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("phone: the dashboard, records list and settings are usable without sideways scrolling (Arabic and English)", async () => {
  for (const lang of ["ar", "en"]) {
    const { page, ctx, errors } = await openApp({ width: 360, height: 740, touch: true, mobile: true, lang });
    const ok = async what => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${lang}: no sideways scroll on ${what}`);
    await ok("the dashboard");
    await page.click("#btnRecords"); await ok("the records list"); await page.evaluate(() => document.querySelector("#dlg").close());
    await openDrawer(page); await page.click("#btnSet"); await ok("settings");
    const d = await page.locator("#dlgSet").boundingBox();
    assert.ok(d.width <= 361 && d.x >= -1, `${lang}: the settings dialog fits the phone (${d.width})`);
    await shot(page, `mobile-settings-${lang}`);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("the page itself cannot be pinch-zoomed by the browser (the sheet zoom does it), so the toolbar stays put", async () => {
  const { page, ctx } = await openApp({ touch: true, mobile: true, width: 390, height: 800 });
  const vp = await page.evaluate(() => document.querySelector('meta[name="viewport"]')?.content || "");
  assert.match(vp, /width=device-width/);
  assert.match(await page.evaluate(() => getComputedStyle(document.querySelector("#stage")).touchAction), /pan-x/);
  await ctx.close();
});
