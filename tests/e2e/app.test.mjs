// First run, language, navigation, privacy of a fresh install.
import { test, after } from "node:test";
import { noPrivateText } from "../unit/privacy.mjs";
import assert from "node:assert/strict";
import { openApp, closeBrowser, shot, openForm, skipSetup } from "./helpers.mjs";

after(closeBrowser);

test("a fresh install shows the first-run wizard, empty (nothing pre-filled), then a clean dashboard", async () => {
  const { page, ctx, errors } = await openApp({ skipSetup: false });
  await page.waitForSelector("#dlgSetup[open]");
  for (const id of ["wCompany", "wUser", "wProject"]) assert.equal(await page.inputValue("#" + id), "", id);
  assert.equal(await page.inputValue("#wVat"), "15");
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), [], "nothing stored before the wizard is answered");
  await page.click("#wSkip");
  await page.waitForFunction(() => window.__sanadReady);
  assert.ok(await page.locator("body.dashboard-mode").count());
  const text = await page.innerText("#dashboard");
  assert.match(text, /0/);
  assert.equal(await page.locator("#dashboard .dash-table tbody tr[data-rec]").count(), 0, "no sample documents");
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem("fs_settings_v1")));
  assert.equal(s.firstRunDone, true);
  assert.equal(s.company, ""); assert.equal(s.logo, ""); assert.deepEqual(s.projects, []);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the wizard stores what the user typed and the brand/projects follow", async () => {
  const { page, ctx, errors } = await openApp({ skipSetup: false });
  await page.waitForSelector("#dlgSetup[open]");
  await page.fill("#wCompany", "Acme Contracting");
  await page.fill("#wUser", "Sara");
  await page.fill("#wProject", "Tower A");
  await page.fill("#wVat", "5");
  await page.click("#wStart");
  await page.waitForFunction(() => window.__sanadReady);
  assert.equal((await page.innerText("#brandSub")).trim(), "Acme Contracting");
  await openForm(page, "MR");
  assert.equal((await page.locator('#pages [data-k="project"]').first().innerText()).trim(), "Tower A");
  const s = await page.evaluate(() => settings);
  assert.deepEqual([s.company, s.user, s.vat, s.project], ["Acme Contracting", "Sara", 5, "Tower A"]);
  // the choice persists across a reload
  await page.reload(); await page.waitForFunction(() => window.__sanadReady);
  assert.equal(await page.locator("#dlgSetup[open]").count(), 0, "wizard is not shown twice");
  assert.equal((await page.innerText("#brandSub")).trim(), "Acme Contracting");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the page contains no private data of the original company", async () => {
  const { page, ctx } = await openApp();
  for (const id of ["MR", "PO", "GRN", "AUT", "HND", "PAY", "SVR"]) {
    await openForm(page, id);
    const t = await page.evaluate(() => document.body.innerText);
    noPrivateText(assert, t, `form ${id}`);
    assert.equal(await page.locator("#pages img").count(), 0, `${id}: no embedded logo image on a virgin install`);
  }
  await ctx.close();
});

test("all seven forms open without errors and render A4 sheets", async () => {
  const { page, ctx, errors } = await openApp();
  for (const id of ["MR", "PO", "GRN", "AUT", "HND", "PAY", "SVR"]) {
    await openForm(page, id);
    await page.waitForTimeout(150);
    const info = await page.evaluate(() => { const s = document.querySelector("#pages .sheet").getBoundingClientRect(); const z = ZOOM.s; return { w: s.width / z, form: document.querySelector("#zw").dataset.form, title: document.querySelector("#title").textContent }; });
    assert.equal(info.form, id);
    assert.ok(Math.abs(info.w - 793.7) < 3, `${id}: sheet is A4 wide (got ${info.w})`);
    assert.ok(info.title.length > 3);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("auto numbering starts at 1 per form and uses the current year", async () => {
  const { page, ctx } = await openApp();
  const y = new Date().getFullYear();
  await openForm(page, "MR"); assert.equal((await page.locator('#pages [data-k="no"]').first().innerText()).trim(), `MR-${y}-0001`);
  await openForm(page, "SVR"); assert.equal((await page.locator('#pages [data-k="no"]').first().innerText()).trim(), `SVR-${y}-0001`);
  await ctx.close();
});

test("language switch: Arabic ⇄ English flips direction, texts and persists", async () => {
  const { page, ctx, errors } = await openApp();
  assert.equal(await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir]).then(a => a.join("/")), "ar/rtl");
  const arTitle = await page.title();
  await page.click("#btnLang");
  assert.equal(await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir].join("/")), "en/ltr");
  assert.notEqual(await page.title(), arTitle);
  assert.match(await page.innerText("#btnSave"), /Save/i);
  assert.match(await page.innerText(".nav"), /Material Requisition|MR/);
  await openForm(page, "SVR");
  assert.match(await page.innerText("#title"), /Site Visit/i);
  // printed documents stay bilingual
  assert.ok((await page.innerText("#pages")).includes("تقرير زيارة موقع"));
  await page.reload(); await page.waitForFunction(() => window.__sanadReady);
  assert.equal(await page.evaluate(() => document.documentElement.dir), "ltr", "language persists");
  await page.click("#btnLang");
  assert.equal(await page.evaluate(() => document.documentElement.dir), "rtl");
  assert.match(await page.innerText("#btnSave"), /حفظ/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("an English-language browser starts in English", async () => {
  const { page, ctx } = await openApp({ lang: "en" });
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
  await ctx.close();
});

test("no interface string leaks as a raw key (i18n coverage across every dialog)", async () => {
  const { page, ctx, errors } = await openApp({ lang: "en" });
  const raw = () => page.evaluate(() => { const bad = []; for (const el of document.querySelectorAll("body *")) { if (el.children.length || el.closest("code")) continue; const s = (el.textContent || "").trim(); if (/^[a-z]+(\.[a-zA-Z]+)+$/.test(s)) bad.push(s); } return bad; });
  assert.deepEqual(await raw(), []);
  for (const open of ["#btnRecords", "#btnVisits", "#btnSet", "#btnDb", "#btnHelp"]) {
    await page.click(open); await page.waitForTimeout(250);
    assert.deepEqual(await raw(), [], open);
    await page.keyboard.press("Escape"); await page.waitForTimeout(100);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the sidebar lists exactly the enabled forms and the top bar is reachable", async () => {
  const { page, ctx } = await openApp();
  assert.equal(await page.locator(".nav button[data-form]").count(), 7);
  await page.click("#btnSet");
  await page.click('[data-tab="2"]');
  await page.uncheck("#fOn_AUT");
  await page.click("#saveSet");
  assert.equal(await page.locator(".nav button[data-form]").count(), 6);
  assert.equal(await page.locator('.nav button[data-form="AUT"]').count(), 0);
  await shot(page, "app-nav-6-forms");
  await ctx.close();
});

test("the unsaved-changes guard protects an edited document", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "MR");
  await page.locator('#pages [data-k="requester"]').first().click(); await page.keyboard.insertText("Omar");
  assert.equal((await page.innerText("#state")).length > 0, true);
  await page.click("#btnDash");
  await page.waitForSelector("#dlgMsg[open]");
  await page.click("#msgCancel");                       // stay
  assert.equal(await page.locator("body.dashboard-mode").count(), 0);
  await page.click("#btnDash");
  await page.waitForSelector("#dlgMsg[open]");
  await page.click("#msgOk");                           // discard
  await page.waitForSelector("body.dashboard-mode");
  await ctx.close();
});

test("the page enforces 'no network': a remote image, script or request is blocked by the browser itself", async () => {
  const { page, ctx, errors } = await openApp();
  const failed = [], answered = []; page.on("requestfailed", r => { if (/^https?:/.test(r.url())) failed.push(r.url() + " → " + (r.failure() || {}).errorText); }); page.on("response", r => { if (/^https?:/.test(r.url())) answered.push(r.url()); });
  const verdict = await page.evaluate(() => new Promise(resolve => {
    const violations = [];
    document.addEventListener("securitypolicyviolation", e => violations.push(e.effectiveDirective));
    const img = new Image(); img.src = "https://tracker.invalid/pixel.png?u=1"; document.body.append(img);
    const s = document.createElement("script"); s.src = "https://tracker.invalid/x.js"; document.head.append(s);
    fetch("https://tracker.invalid/api").catch(() => violations.push("fetch-failed"));
    setTimeout(() => resolve(violations), 700);
  }));
  assert.ok(verdict.some(v => v.startsWith("img-src")), "remote image blocked: " + verdict);
  assert.ok(verdict.some(v => v.startsWith("script-src")), "remote script blocked: " + verdict);
  assert.ok(verdict.some(v => v.startsWith("connect-src")), "remote fetch blocked: " + verdict);
  await page.waitForTimeout(300);
  assert.deepEqual(answered, [], "no server ever answered");
  assert.ok(failed.length >= 2 && failed.every(f => /csp/i.test(f)), "every outgoing request was refused by the policy: " + failed.join(" | "));
  await ctx.close();
});
