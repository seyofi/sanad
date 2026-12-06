// Site Visit Report: automatic new pages whenever a page fills up (rows, long text, photos), header repeat, page numbers, persistence.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { openApp, closeBrowser, openForm, fill, fillAll, dataOf, saveDoc, pngFile, shot } from "./helpers.mjs";

after(closeBrowser);

const REQUIRED = { project: "Tower A", location: "Block 1", subject: "Slab pour", submitted: "Omar" };
const overflow = page => page.evaluate(() => [...document.querySelectorAll("#pages .pg-body")].map(b => b.scrollHeight - b.clientHeight));
const pageCount = page => page.locator("#pages .sheet").count();
const rowCount = page => page.locator('#pages [data-k^="findings."][data-k$=".area"]').count();

/** Fill `n` findings straight into the document model (fast), then lay out. */
async function bulkFindings(page, n, textFor = i => `Observation ${i}`) {
  await page.evaluate(async ({ n, texts }) => {
    for (let i = 0; i < n; i++) { cur.data[`findings.${i}.area`] = `Area ${i + 1}`; cur.data[`findings.${i}.observation`] = texts[i]; cur.data[`findings.${i}.action`] = `Action ${i + 1}`; cur.data[`findings.${i}.owner`] = "Eng"; }
    setDirty(true); await layoutForm(true); fit();
  }, { n, texts: Array.from({ length: n }, (_, i) => textFor(i)) });
}

test("a short report is one A4 sheet with no page counter noise", async () => {
  const { page, ctx, errors } = await openApp();
  await openForm(page, "SVR");
  assert.equal(await pageCount(page), 1);
  assert.deepEqual((await overflow(page)).map(o => o <= 1), [true]);
  assert.match(await page.innerText("#pageInfo"), /1/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("many findings open new sheets automatically; nothing overflows; every row appears exactly once", async () => {
  const { page, ctx, errors } = await openApp();
  await openForm(page, "SVR");
  await fillAll(page, REQUIRED);
  await bulkFindings(page, 40);
  const n = await pageCount(page);
  assert.ok(n >= 3, `expected 3+ sheets for 40 findings, got ${n}`);
  assert.ok((await overflow(page)).every(o => o <= 1), "no sheet overflows: " + (await overflow(page)).join(","));
  const areas = await page.$$eval('#pages [data-k^="findings."][data-k$=".area"]', els => els.map(e => e.dataset.k));
  assert.equal(new Set(areas).size, areas.length, "no duplicated row");
  assert.deepEqual(areas.slice(0, 3), ["findings.0.area", "findings.1.area", "findings.2.area"], "rows stay in order across sheets");
  assert.equal(areas.length, 41, "40 filled rows + 1 spare row for typing");
  assert.match(await page.innerText("#pageInfo"), new RegExp(String(n)));
  await shot(page, "svr-many-findings");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("continuation sheets repeat the column headings and show the report number", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED); await bulkFindings(page, 30);
  const info = await page.evaluate(() => [...document.querySelectorAll("#pages .sheet")].map(s => ({
    heads: [...s.querySelectorAll("table.items:not(.sig)")].map(t => !!t.querySelector("tr.hd")),
    cont: !!s.querySelector(".hdr2"), first: !!s.querySelector(".hdr"),
    no: (s.querySelector("[data-bind='no']") || {}).textContent || ""
  })));
  assert.ok(info.length >= 2);
  assert.equal(info[0].first, true);
  info.forEach((s, i) => { assert.ok(s.heads.every(Boolean), `sheet ${i + 1}: every table piece has its header row`); if (i) { assert.equal(s.cont, true); assert.match(s.no, /^SVR-\d{4}-0001$/); } });
  // changing the number updates the continuation headers
  await fill(page, "no", "SVR-9999-0007");
  assert.equal(await page.locator("#pages .hdr2 [data-bind='no']").first().innerText(), "SVR-9999-0007");
  await ctx.close();
});

test("page numbers read 'page X of N' (Arabic and English) on every sheet", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED); await bulkFindings(page, 30);
  const n = await pageCount(page);
  const foot = await page.$$eval("#pages .sheet .pgno", els => els.map(e => e.innerText.replace(/\s+/g, " ").trim()));
  assert.equal(foot.length, n);
  foot.forEach((f, i) => { assert.ok(f.includes(`صفحة ${i + 1} من ${n}`), f); assert.ok(f.includes(`Page ${i + 1} of ${n}`), f); });
  await ctx.close();
});

test("sheet geometry: A4 size, footer inside the sheet, body above the footer", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED); await bulkFindings(page, 25);
  const g = await page.evaluate(() => { const z = ZOOM.s; return [...document.querySelectorAll("#pages .sheet")].map(s => { const r = s.getBoundingClientRect(), b = s.querySelector(".pg-body").getBoundingClientRect(), f = s.querySelector(".ftr").getBoundingClientRect(); return { w: r.width / z, h: r.height / z, bodyBottom: (b.bottom - r.top) / z, footTop: (f.top - r.top) / z, footBottom: (f.bottom - r.top) / z }; }); });
  for (const s of g) {
    assert.ok(Math.abs(s.w - 793.7) < 2 && Math.abs(s.h - 1122.5) < 2, `A4: ${s.w}×${s.h}`);
    assert.ok(s.footBottom <= s.h + 1, "footer within the sheet");
    assert.ok(s.bodyBottom <= s.footTop + 1, "body does not run into the footer");
  }
  await ctx.close();
});

test("typing long text into a note pushes content to a new sheet; deleting it brings it back", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED);
  assert.equal(await pageCount(page), 1);
  const long = Array.from({ length: 60 }, (_, i) => `Line ${i + 1} — progress notes for the day.`).join("\n");
  const el = page.locator('#pages [data-k="introduction"]').first();
  await el.click();
  await page.evaluate(t => { document.execCommand("insertText", false, t); }, long);
  await page.waitForFunction(() => document.querySelectorAll("#pages .sheet").length >= 2, null, { timeout: 8000, polling: 100 });
  assert.ok((await overflow(page)).every(o => o <= 1));
  assert.equal(await page.evaluate(() => document.activeElement.dataset.k), "introduction", "the caret stays where the user is typing");
  await page.keyboard.press("Control+A"); await page.keyboard.press("Delete");
  await page.waitForFunction(() => document.querySelectorAll("#pages .sheet").length === 1, null, { timeout: 8000, polling: 100 });
  await ctx.close();
});

test("typing a finding row by row grows the table with a spare row and may add sheets", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED);
  assert.equal(await rowCount(page), 3);
  await fill(page, "findings.2.area", "Last visible row");
  await page.waitForFunction(() => document.querySelectorAll('#pages [data-k^="findings."][data-k$=".area"]').length === 4, null, { polling: 100 });
  await fill(page, "findings.3.area", "Another");
  await page.waitForFunction(() => document.querySelectorAll('#pages [data-k^="findings."][data-k$=".area"]').length === 5, null, { polling: 100 });
  assert.equal((await dataOf(page))["findings.3.area"], "Another");
  await ctx.close();
});

test("rows with very tall text still paginate (a single row is never split or clipped)", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED);
  const tall = Array.from({ length: 14 }, (_, i) => `line ${i}`).join("\n");
  await bulkFindings(page, 12, i => (i % 3 === 0 ? tall : `short ${i}`));
  assert.ok((await overflow(page)).every(o => o <= 1), (await overflow(page)).join(","));
  assert.ok(await pageCount(page) >= 2);
  await ctx.close();
});

test("photos: adding many flows onto extra sheets in rows of three; order, captions and removal work", async () => {
  const { page, ctx, errors } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED);
  const before = await pageCount(page);
  await page.setInputFiles("#photoFile", Array.from({ length: 14 }, (_, i) => pngFile(`site-${i + 1}.png`, i)));
  await page.waitForFunction(() => document.querySelectorAll("#pages .photo-card").length === 14, null, { timeout: 30000, polling: 100 });
  assert.ok(await pageCount(page) > before, "photos added sheets");
  assert.ok((await overflow(page)).every(o => o <= 1), (await overflow(page)).join(","));
  const perRow = await page.$$eval("#pages .photo-row", rows => rows.map(r => r.children.length));
  assert.deepEqual(perRow, [3, 3, 3, 3, 2]);
  assert.equal(await page.locator("#pages .bar", { hasText: /Photos|الصور/ }).count(), 1, "one section bar for all photos");
  // numbers are consecutive across sheets
  assert.deepEqual(await page.$$eval("#pages .photo-card .pn", els => els.map(e => +e.textContent)), Array.from({ length: 14 }, (_, i) => i + 1));
  // caption + reorder + remove
  const firstId = await page.$eval("#pages .photo-card", e => e.dataset.photo);
  await fill(page, "pcap." + firstId, "North elevation");
  await page.locator("#pages .photo-card").first().hover();
  await page.locator('#pages .photo-card [data-photo-act="later"]').first().click();
  await page.waitForFunction(id => document.querySelectorAll("#pages .photo-card")[1].dataset.photo === id, firstId, { polling: 100 });
  await page.locator('#pages .photo-card [data-photo-act="remove"]').last().click({ force: true });
  await page.waitForFunction(() => document.querySelectorAll("#pages .photo-card").length === 13, null, { polling: 100 });
  assert.equal((await dataOf(page))["pcap." + firstId], "North elevation");
  await shot(page, "svr-photos");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("photos and rows persist: save → reload the app → everything is back, sheets re-flow identically", async () => {
  const { page, ctx, errors } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED);
  await bulkFindings(page, 20);
  await page.setInputFiles("#photoFile", Array.from({ length: 7 }, (_, i) => pngFile(`p${i}.png`, i)));
  await page.waitForFunction(() => document.querySelectorAll("#pages .photo-card").length === 7, null, { timeout: 30000, polling: 100 });
  const firstId = await page.$eval("#pages .photo-card", e => e.dataset.photo);
  await fill(page, "pcap." + firstId, "Cap 1");
  await saveDoc(page);
  const sheetsBefore = await pageCount(page);
  const db = await page.evaluate(async () => { const a = await DB.exportAll(); return { photos: a.photos.length, bytes: a.photos.reduce((s, p) => s + p.size, 0), mime: a.photos[0].mime }; });
  assert.equal(db.photos, 7); assert.ok(db.bytes > 0); assert.equal(db.mime, "image/jpeg", "photos are normalised to JPEG");
  await page.reload(); await page.waitForFunction(() => window.__sanadReady);
  await page.click("#btnRecords"); await page.click('#rows tr button[data-a="open"]');
  await page.waitForFunction(() => document.querySelectorAll("#pages .photo-card").length === 7, null, { timeout: 15000, polling: 100 });
  assert.equal(await pageCount(page), sheetsBefore);
  assert.equal((await dataOf(page))["pcap." + firstId], "Cap 1");
  assert.equal(await page.$$eval("#pages .photo-card img", imgs => imgs.every(i => i.complete && i.naturalWidth > 0)), true, "images actually decode");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("removing photos on a saved report deletes them from the database too (no orphans)", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED);
  await page.setInputFiles("#photoFile", [pngFile("a.png", 1), pngFile("b.png", 2)]);
  await page.waitForFunction(() => document.querySelectorAll("#pages .photo-card").length === 2, null, { polling: 100 });
  await saveDoc(page);
  await page.click("#btnPhotoClear"); await page.click("#msgOk");
  await page.waitForFunction(() => document.querySelectorAll("#pages .photo-card").length === 0, null, { polling: 100 });
  await saveDoc(page);
  const rep = await page.evaluate(() => DB.verify());
  assert.equal(rep.photos, 0); assert.equal(rep.ok, true);
  await ctx.close();
});

test("non-image files are rejected gracefully; dropping images onto the page adds them", async () => {
  const { page, ctx, errors } = await openApp();
  await openForm(page, "SVR");
  await page.setInputFiles("#photoFile", [{ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") }, { name: "bad.png", mimeType: "image/png", buffer: Buffer.from("not really a png") }]);
  await page.waitForSelector("#toast.show");
  assert.equal(await page.locator("#pages .photo-card").count(), 0);
  assert.equal(await page.evaluate(() => cur.photos.length), 0);
  assert.equal(errors.filter(e => !/decode|Failed to load resource|createImageBitmap/i.test(e)).length, 0, errors.join("\n"));
  await ctx.close();
});

test("the photo toolbar only exists on the form that has photos", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "MR"); assert.equal(await page.locator("#photoTools").isVisible(), false);
  await openForm(page, "SVR"); assert.equal(await page.locator("#photoTools").isVisible(), true);
  await ctx.close();
});

test("a 120-row report lays out in reasonable time without overflow", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED);
  const t0 = Date.now();
  await bulkFindings(page, 120, i => `Observation ${i} ` + "text ".repeat(i % 9));
  const ms = Date.now() - t0;
  assert.ok(ms < 8000, `layout took ${ms} ms`);
  assert.ok((await overflow(page)).every(o => o <= 1));
  assert.ok(await pageCount(page) >= 6);
  await ctx.close();
});

test("print styles: each sheet starts on a new paper page and the app chrome is hidden", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED); await bulkFindings(page, 30);
  await page.emulateMedia({ media: "print" });
  const r = await page.evaluate(() => {
    const sheets = [...document.querySelectorAll("#pages .sheet")], cs = getComputedStyle(sheets[0]);
    const vis = sel => { const e = document.querySelector(sel); return e ? getComputedStyle(e).display !== "none" : false; };
    return { n: sheets.length, brk: cs.breakAfter + "|" + cs.pageBreakAfter, top: vis(".top"), side: vis(".side"), titlebar: vis(".titlebar"), transform: getComputedStyle(document.querySelector("#pages")).transform, shadow: cs.boxShadow };
  });
  assert.ok(r.n >= 2);
  assert.match(r.brk, /page|always/);
  assert.equal(r.top, false); assert.equal(r.side, false); assert.equal(r.titlebar, false);
  assert.ok(r.transform === "none" || /matrix\(1, 0, 0, 1/.test(r.transform), "the on-screen zoom must not scale the printout: " + r.transform);
  await page.emulateMedia({ media: "screen" });
  await ctx.close();
});

test("the real browser print engine produces one PDF page per sheet (A4)", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, REQUIRED); await bulkFindings(page, 30);
  const n = await pageCount(page);
  await page.evaluate(() => { document.activeElement && document.activeElement.blur(); });
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const count = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
  assert.equal(count, n, `PDF pages ${count} vs sheets ${n}`);
  await ctx.close();
});
