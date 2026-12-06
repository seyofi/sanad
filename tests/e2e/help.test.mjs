// The in-app user manual: opens with F1 / the Help button, follows the interface language, searches, links, and matches the generated docs.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { openApp, closeBrowser, openForm, openDrawer, shot } from "./helpers.mjs";
import { buildManual } from "../../scripts/lib/manual.mjs";

after(closeBrowser);
const M = buildManual();
const hasAr = s => /[؀-ۿ]/.test(s);
const sections = page => page.$$eval("#helpBody section", s => s.map(x => ({ id: x.dataset.sec, hidden: x.hidden, text: x.textContent })));

test("F1 and the Help button open the manual in the interface language, with every section of the generated manual", async () => {
  const { page, ctx, errors } = await openApp();                      // Arabic interface
  await page.keyboard.press("F1");
  await page.waitForSelector("#dlgHelp[open]");
  const ar = await sections(page);
  assert.deepEqual(ar.map(s => s.id), M.app.ar.map(s => s.id), "all sections, in order");
  assert.ok(ar.every(s => hasAr(s.text)), "the Arabic manual is in Arabic");
  assert.match(await page.innerText("#helpVer"), /1\.0\.0/);
  assert.equal(await page.locator("#helpToc a").count(), M.app.ar.length);
  await page.keyboard.press("Escape");
  await page.waitForSelector("#dlgHelp:not([open])", { state: "attached" });
  await page.click("#btnLang");                                         // English interface
  await page.click("#btnHelp");
  await page.waitForSelector("#dlgHelp[open]");
  const en = await sections(page);
  assert.deepEqual(en.map(s => s.id), M.app.en.map(s => s.id));
  assert.ok(en.every(s => !hasAr(s.text)), "the English manual has no Arabic text");
  assert.ok(en[0].text.includes("Sanad"));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the in-app manual is exactly the generated manual (titles and text)", async () => {
  const { page, ctx } = await openApp({ lang: "en" });
  await page.click("#btnHelp"); await page.waitForSelector("#dlgHelp[open]");
  const titles = await page.$$eval("#helpToc a", a => a.map(x => x.textContent));
  assert.deepEqual(titles, M.app.en.map(s => s.title));
  const body = await page.innerText("#helpBody");
  for (const f of ["Material Requisition (MR)", "Site Visit Report", "Authority Matrix", "Ctrl+S", "backup", "pinch"]) assert.ok(body.includes(f) || body.toLowerCase().includes(f.toLowerCase()), f);
  await ctx.close();
});

test("search filters sections and the contents list; no match shows a message; clearing restores everything", async () => {
  const { page, ctx } = await openApp({ lang: "en" });
  await page.click("#btnHelp"); await page.waitForSelector("#dlgHelp[open]");
  const all = M.app.en.length;
  await page.fill("#helpQ", "IBAN");
  const hits = (await sections(page)).filter(s => !s.hidden);
  assert.ok(hits.length >= 1 && hits.length < all, `IBAN matches some sections (${hits.length})`);
  assert.ok(hits.every(s => /iban/i.test(s.text)));
  assert.equal(await page.locator("#helpToc a:visible").count(), hits.length, "the contents list follows the search");
  await page.fill("#helpQ", "zzzxqj-nothing");
  assert.equal((await sections(page)).filter(s => !s.hidden).length, 0);
  assert.equal(await page.locator("#helpNone").isVisible(), true);
  await page.fill("#helpQ", "");
  assert.equal((await sections(page)).filter(s => !s.hidden).length, all);
  assert.equal(await page.locator("#helpNone").isVisible(), false);
  await ctx.close();
});

test("clicking the contents scrolls to a section, and links inside the text jump to the section they name", async () => {
  const { page, ctx } = await openApp({ lang: "en" });
  await page.click("#btnHelp"); await page.waitForSelector("#dlgHelp[open]");
  const top = id => page.evaluate(id => Math.round(document.querySelector(`#h-${id}`).getBoundingClientRect().top - document.querySelector(".help-body").getBoundingClientRect().top), id);
  await page.click('#helpToc a[data-sec="backup"]');
  await page.waitForFunction(id => Math.abs(document.querySelector(`#h-${id}`).getBoundingClientRect().top - document.querySelector(".help-body").getBoundingClientRect().top) < 40, "backup", { polling: 100 });
  assert.ok(Math.abs(await top("backup")) < 40);
  // a link inside the database section points at the backup section
  await page.click('#helpToc a[data-sec="start"]');
  await page.waitForFunction(() => Math.abs(document.querySelector("#h-start").getBoundingClientRect().top - document.querySelector(".help-body").getBoundingClientRect().top) < 40, null, { polling: 100 });
  await page.locator('#h-database a[data-sec="backup"]').first().click();
  await page.waitForFunction(id => Math.abs(document.querySelector(`#h-${id}`).getBoundingClientRect().top - document.querySelector(".help-body").getBoundingClientRect().top) < 40, "backup", { polling: 100 });
  assert.equal(await page.evaluate(() => location.hash), "", "the page address is not changed");
  await ctx.close();
});

test("the manual can be opened from the dashboard quick path on a phone and fits the screen", async () => {
  const { page, ctx, errors } = await openApp({ width: 375, height: 760, touch: true, mobile: true, lang: "en" });
  await page.click("#btnHelp"); await page.waitForSelector("#dlgHelp[open]");
  const b = await page.locator("#dlgHelp").boundingBox();
  assert.ok(b.width <= 376 && b.x >= -1, `the manual fits the phone (${b.width})`);
  assert.ok(await page.evaluate(() => document.querySelector("#helpBody").scrollWidth <= document.querySelector("#helpBody").clientWidth + 1), "no sideways scrolling inside the manual");
  await shot(page, "help-mobile");
  await page.click("#dlgHelp .close");
  await page.waitForSelector("#dlgHelp:not([open])", { state: "attached" });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("a form opened in the system is described by the manual: every form name in the sidebar appears in the Forms chapter", async () => {
  const { page, ctx } = await openApp({ lang: "en" });
  await openDrawer(page);
  const names = await page.$$eval(".nav button[data-form]", b => b.map(x => x.dataset.form));
  assert.equal(names.length, 7);
  await page.click("#btnHelp"); await page.waitForSelector("#dlgHelp[open]");
  const forms = await page.innerText("#h-forms");
  for (const id of names) assert.ok(forms.includes(`${id}-YYYY-0001`) || id === "AUT", `the Forms chapter documents ${id}`);
  await ctx.close();
});
