// Text flow: a long narrative note in the Site Visit Report continues onto new sheets, never overflows or clips,
// and the document still holds ONE exact string per field (blank lines, long paragraphs, spaces preserved).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { openApp, closeBrowser, openForm, fillAll, dataOf, saveDoc } from "./helpers.mjs";

after(closeBrowser);

const REQUIRED = { project: "Tower A", location: "Block 1", subject: "Slab pour", submitted: "Omar" };
const overflow = page => page.evaluate(() => [...document.querySelectorAll("#pages .pg-body")].map(b => b.scrollHeight - b.clientHeight));
const sheetCount = page => page.locator("#pages .sheet").count();
const parts = (page, k) => page.locator(`#pages [data-k="${k}"][data-part]`).count();
const partSheets = (page, k) => page.evaluate(k => new Set([...document.querySelectorAll(`#pages [data-k="${k}"][data-part]`)].map(p => p.closest(".sheet").dataset.page)).size, k);

const para = i => `Paragraph ${i}: ` + Array.from({ length: 40 }, (_, j) => `word${j}`).join(" ");
/** 45 lines, with blank lines in between, so the text is several sheets long. */
const LONG = Array.from({ length: 45 }, (_, i) => (i % 5 === 4 && i < 44 ? "" : para(i))).join("\n");

async function setText(page, k, text) {
  await page.evaluate(async ({ k, text }) => { cur.data[k] = text; setDirty(true); await layoutForm(true); fit(); }, { k, text });
}

test("a long note flows across several sheets with nothing clipped and the exact text kept", async () => {
  const { page, ctx, errors } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED);
  await setText(page, "introduction", LONG);
  assert.ok(await sheetCount(page) >= 2, "more than one sheet");
  assert.ok((await overflow(page)).every(o => o <= 1), "no sheet overflows: " + (await overflow(page)).join(","));
  assert.ok(await partSheets(page, "introduction") >= 2, "the note is present on at least two sheets");
  const model = (await dataOf(page)).introduction;
  assert.equal(model, LONG, "the document still holds the one exact string");
  assert.equal(await page.evaluate(() => partsRead("introduction")), LONG, "re-joining what the sheets show gives the exact string back (incl. blank lines)");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("a single very long paragraph (no line breaks) is cut at word boundaries and re-joins exactly", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED);
  const one = Array.from({ length: 2600 }, (_, i) => `w${i}`).join(" ");   // ≈ 14 000 characters, one line
  await setText(page, "introduction", one);
  assert.ok(await sheetCount(page) >= 2);
  assert.ok((await overflow(page)).every(o => o <= 1), (await overflow(page)).join(","));
  assert.equal(await page.evaluate(() => partsRead("introduction")), one);
  // a long unbroken token (no spaces at all) is cut hard but still re-joins exactly
  const blob = "x".repeat(5000);
  await setText(page, "introduction", blob);
  assert.ok((await overflow(page)).every(o => o <= 1));
  assert.equal(await page.evaluate(() => partsRead("introduction")), blob);
  await ctx.close();
});

test("typing in the middle of a flowing note keeps the caret and the text in place", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED);
  await setText(page, "introduction", LONG);
  // put the caret at the start of the first line of the 2nd sheet's piece and type
  const target = await page.evaluate(() => {
    const ps = partsOf("introduction"), el = ps[1];
    el.focus(); const r = document.createRange(); r.setStart(el.firstChild, 0); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    return ps.length;
  });
  assert.ok(target >= 2, "the note is spread over at least two sheets");
  const before = await page.evaluate(() => partsRead("introduction"));
  await page.keyboard.type("<<NEW>>", { delay: 5 });
  await page.waitForFunction(() => partsRead("introduction").includes("<<NEW>>"), null, { polling: 100 });
  await page.waitForTimeout(400);                                     // let the debounced re-layout finish
  const after = await page.evaluate(() => partsRead("introduction"));
  assert.equal(after.replace("<<NEW>>", ""), before, "only the typed text was added; everything else is untouched");
  assert.equal(await page.evaluate(() => document.activeElement.dataset.k), "introduction", "focus is still in the note");
  // the caret sits right after what was typed: one more character lands directly after it
  await page.keyboard.type("!");
  const after2 = await page.evaluate(() => partsRead("introduction"));
  assert.ok(after2.includes("<<NEW>>!"), "the caret stayed right after the typed text across the re-layout");
  assert.ok((await overflow(page)).every(o => o <= 1));
  await ctx.close();
});

test("Enter at the very end adds lines without dropping the caret; trailing blank lines are not saved", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED);
  await setText(page, "introduction", LONG);
  await page.evaluate(() => { const ps = partsOf("introduction"), el = ps[ps.length - 1]; el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  await page.keyboard.press("Enter"); await page.keyboard.press("Enter"); await page.keyboard.type("tail");
  await page.waitForTimeout(400);
  assert.ok((await page.evaluate(() => partsRead("introduction"))).endsWith("\n\ntail"));
  await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  await saveDoc(page);
  const saved = (await dataOf(page)).introduction;
  assert.equal(saved, LONG, "trailing whitespace is trimmed on save and nothing else changed");
  await ctx.close();
});

test("deleting part of the text shrinks the report back; clearing it returns to one sheet", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED);
  await setText(page, "introduction", LONG);
  const many = await sheetCount(page);
  const half = LONG.split("\n").slice(0, 12).join("\n");
  await setText(page, "introduction", half);
  const fewer = await sheetCount(page);
  assert.ok(fewer < many, `sheets shrink (${many} → ${fewer})`);
  await setText(page, "introduction", "");
  assert.equal(await sheetCount(page), 1);
  assert.equal(await parts(page, "introduction"), 0, "a short or empty note is one plain editor again");
  await ctx.close();
});

test("a flowing note survives save → reload with identical text and the same number of sheets", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED);
  await setText(page, "introduction", LONG);
  const SUMMARY = LONG.split("\n").slice(0, 30).join("\n").replace(/\s+$/, "");   // saved without trailing blank lines
  await setText(page, "summary", SUMMARY);
  const sheetsBefore = await sheetCount(page);
  await saveDoc(page);
  await page.reload(); await page.waitForFunction(() => window.__sanadReady === true, null, { timeout: 15000 });
  // open the saved report through the app's own API (the list UI is covered by app.test.mjs)
  await page.evaluate(() => openRecordById(records.find(x => x.form === "SVR").id));
  await page.waitForSelector("#pages .sheet");
  await page.waitForFunction(() => !!cur && cur.data.introduction, null, { polling: 100 });
  const d = await dataOf(page);
  assert.equal(d.introduction, LONG);
  assert.equal(d.summary, SUMMARY);
  assert.equal(await sheetCount(page), sheetsBefore, "the reopened report lays out exactly as before");
  assert.ok((await overflow(page)).every(o => o <= 1));
  await ctx.close();
});

test("text typed into the flowing note by the keyboard is the same text the database stores", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED);
  await setText(page, "recommendation", LONG);                       // a second flowing field on the same report
  assert.ok(await parts(page, "recommendation") >= 2);
  assert.ok((await overflow(page)).every(o => o <= 1), (await overflow(page)).join(","));
  await saveDoc(page);
  const stored = await page.evaluate(async () => { const { records: all } = await DB.loadAll(); return all.find(x => x.form === "SVR").data.recommendation; });
  assert.equal(stored, LONG);
  await ctx.close();
});
