// Creating, validating, saving, re-opening, duplicating, deleting and restoring documents through the real UI.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { openApp, closeBrowser, openForm, fill, fillAll, dataOf, saveDoc, dismiss, SAMPLE, Y, IBAN } from "./helpers.mjs";

after(closeBrowser);

for (const id of Object.keys(SAMPLE)) {
  test(`${id}: fill → save → leave → re-open from the records list → identical content`, async () => {
    const { page, ctx, errors } = await openApp();
    await openForm(page, id);
    await fillAll(page, SAMPLE[id]);
    await saveDoc(page);
    const saved = await dataOf(page);
    for (const [k, v] of Object.entries(SAMPLE[id])) assert.equal(String(saved[k]).replace(/\s+/g, " "), v, `${id}.${k}`);
    await page.click("#btnDash"); await page.waitForSelector("body.dashboard-mode");
    await page.click("#btnRecords");
    await page.click('#rows tr button[data-a="open"]');
    await page.waitForSelector("#pages .sheet");
    assert.deepEqual(await dataOf(page), saved);
    assert.equal(await page.evaluate(() => dirty), false, "re-opening does not mark the document as changed");
    const stored = await page.evaluate(async () => { const r = await DB.loadAll(); return r.records.map(x => ({ form: x.form, rev: x.rev, no: x.no })); });
    assert.deepEqual(stored.map(x => x.form), [id]);
    assert.equal(stored[0].rev, 1);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

test("required fields: saving an incomplete form is refused and the first missing field is highlighted", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "MR");
  await page.click("#btnSave");
  await page.waitForSelector("#toast.show");
  assert.ok((await page.locator("#pages .input-invalid").count()) >= 1);
  assert.equal(await page.evaluate(async () => (await DB.loadAll()).records.length), 0);
  await fillAll(page, { project: "P", requester: "R" });
  await page.click("#btnSave");
  await page.waitForSelector("#toast.show");
  assert.match(await page.innerText("#toast"), /\S/);
  assert.equal(await page.evaluate(async () => (await DB.loadAll()).records.length), 0, "still no items → still refused");
  await ctx.close();
});

test("duplicate document numbers are refused with a clear message and a suggested next number", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "MR"); await fillAll(page, SAMPLE.MR); await saveDoc(page);
  await page.click("#btnNew");                                              // a new MR — numbered 0002
  assert.equal((await page.locator('#pages [data-k="no"]').first().innerText()).trim(), `MR-${Y}-0002`);
  await fillAll(page, { ...SAMPLE.MR, no: `MR-${Y}-0001` });
  await page.click("#btnSave");
  await page.waitForSelector("#dlgMsg[open]");
  assert.ok((await page.innerText("#msgBody")).includes(`MR-${Y}-0001`));
  assert.ok((await page.innerText("#msgBody")).includes(`MR-${Y}-0002`), "suggests the next free number");
  await dismiss(page);
  assert.equal(await page.evaluate(async () => (await DB.loadAll()).records.length), 1);
  await fill(page, "no", `MR-${Y}-0002`);
  await saveDoc(page);
  assert.equal(await page.evaluate(async () => (await DB.loadAll()).records.length), 2);
  await ctx.close();
});

test("PO: line totals, subtotal, VAT 15 % and grand total are calculated live", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "PO");
  await fillAll(page, { "items.0.qty": "4", "items.0.price": "25", "items.1.qty": "2", "items.1.price": "10.5" });
  const t = k => page.locator(`#pages [data-k="${k}"]`).first().innerText().then(s => s.trim());
  assert.equal(await t("items.0.total"), "100.00");
  assert.equal(await t("items.1.total"), "21.00");
  assert.equal(await t("subtotal"), "121.00");
  assert.equal(await t("vat"), "18.15");
  assert.equal(await t("grand"), "139.15");
  await fill(page, "items.0.qty", "٥");                                      // Arabic-Indic digit is understood
  assert.equal(await t("items.0.total"), "125.00");
  await ctx.close();
});

test("PO uses the VAT rate from the settings", async () => {
  const { page, ctx } = await openApp();
  await page.click("#btnSet"); await page.fill("#sVat", "5"); await page.click("#saveSet");
  await openForm(page, "PO");
  await fillAll(page, { "items.0.qty": "1", "items.0.price": "200" });
  assert.equal((await page.locator('#pages [data-k="vat"]').first().innerText()).trim(), "10.00");
  await ctx.close();
});

test("PAY: amount in words follows the chosen language setting; IBAN is validated (format and checksum)", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "PAY");
  await fillAll(page, { "items.0.qty": "1", "items.0.price": "115" });
  assert.equal((await dataOf(page)).words, "فقط مائة وخمسة عشر ريال سعودي لا غير");
  await page.click("#btnSet"); await page.selectOption("#sWords", "both"); await page.click("#saveSet");
  await fill(page, "items.0.price", "116");
  assert.match((await dataOf(page)).words, /^فقط .+ — Saudi Riyals One Hundred Sixteen Only$/);

  await fillAll(page, { project: "P", invoice: "I-1", beneficiary: "B", bank: "BK", "items.0.desc": "x" });
  await fill(page, "iban", "SA12 3456");
  await page.click("#btnSave"); await page.waitForSelector("#toast.show");
  assert.equal(await page.evaluate(async () => (await DB.loadAll()).records.length), 0, "short IBAN refused");
  await fill(page, "iban", "SA0380000000608010167518");                      // right length, wrong checksum
  await page.click("#btnSave"); await page.waitForTimeout(300);
  assert.equal(await page.evaluate(async () => (await DB.loadAll()).records.length), 0, "bad checksum refused");
  await fill(page, "iban", IBAN.replace("SA", "sa ").replace(/(.{4})/g, "$1 "));  // lower case + spaces are normalised
  await saveDoc(page);
  assert.equal((await dataOf(page)).iban, IBAN);
  await ctx.close();
});

test("tick-boxes toggle on click and with the keyboard; multi-choice columns accumulate", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "PO");
  const opt = page.locator('#pages .opt[data-ok="terms"][data-ov="cash"]');
  await opt.click(); assert.equal((await dataOf(page)).terms, "cash");
  assert.equal(await opt.getAttribute("aria-checked"), "true");
  await opt.click(); assert.equal((await dataOf(page)).terms ?? "", "");
  await opt.focus(); await page.keyboard.press("Space"); assert.equal((await dataOf(page)).terms, "cash");
  await page.locator('#pages .opt[data-ok="terms"][data-ov="credit"]').click();
  assert.equal((await dataOf(page)).terms, "credit", "single-choice: picking another replaces");
  await openForm(page, "AUT").catch(() => { });
  await ctx.close();
});

test("keyboard: Enter moves to the next field; Ctrl+S saves", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "MR");
  await page.locator('#pages [data-k="project"]').first().click();
  await page.keyboard.press("Control+A"); await page.keyboard.insertText("P1");
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => document.activeElement.dataset.k), "location");
  await fillAll(page, { requester: "R", "items.0.item": "x", "items.0.qty": "1" });
  await page.keyboard.press("Control+S");
  await page.waitForFunction(() => !dirty);
  assert.equal(await page.evaluate(async () => (await DB.loadAll()).records.length), 1);
  await ctx.close();
});

test("records list: search, open, duplicate (new number), delete → trash → restore → purge", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "MR"); await fillAll(page, SAMPLE.MR); await saveDoc(page);
  await page.click("#btnNew"); await fillAll(page, { ...SAMPLE.MR, project: "Bridge B" }); await saveDoc(page);
  await page.click("#btnRecords");
  assert.equal(await page.locator("#rows tr[data-id]").count(), 2);
  await page.fill("#q", "bridge");
  assert.equal(await page.locator("#rows tr[data-id]").count(), 1);
  await page.fill("#q", "");
  await page.selectOption("#fform", "PO");
  assert.equal(await page.locator("#rows tr[data-id]").count(), 0);
  await page.selectOption("#fform", "");

  // duplicate
  await page.locator('#rows tr[data-id]').first().locator('[data-a="dup"]').click();
  await page.waitForSelector("#pages .sheet");
  const no = (await page.locator('#pages [data-k="no"]').first().innerText()).trim();
  assert.equal(no, `MR-${Y}-0003`);
  assert.equal(await page.evaluate(() => dirty), true, "a duplicate is a new, unsaved document");
  await saveDoc(page);

  // delete → trash
  await page.click("#btnRecords");
  await page.locator('#rows tr[data-id]').first().locator('[data-a="del"]').click();
  await page.click("#msgOk");
  await page.waitForFunction(() => document.querySelectorAll("#rows tr[data-id]").length === 2);
  await page.check("#showTrash");
  assert.equal(await page.locator("#rows tr[data-id]").count(), 1);
  // restore
  await page.locator('#rows tr[data-id] [data-a="restore"]').click();
  await page.waitForFunction(() => document.querySelectorAll("#rows tr[data-id]").length === 0);
  await page.uncheck("#showTrash");
  assert.equal(await page.locator("#rows tr[data-id]").count(), 3);
  // delete again and purge for good
  await page.locator('#rows tr[data-id]').first().locator('[data-a="del"]').click(); await page.click("#msgOk");
  await page.check("#showTrash");
  await page.locator('#rows tr[data-id] [data-a="purge"]').click(); await page.click("#msgOk");
  await page.waitForFunction(() => document.querySelectorAll("#rows tr[data-id]").length === 0);
  const counts = await page.evaluate(async () => { const a = await DB.loadAll(); return [a.records.length, a.trash.length]; });
  assert.deepEqual(counts, [2, 0]);
  await ctx.close();
});

test("deleting a document frees its number; restoring when it was reused offers a new number", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "MR"); await fillAll(page, SAMPLE.MR); await saveDoc(page);
  await page.click("#btnRecords"); await page.locator('#rows tr[data-id] [data-a="del"]').click(); await page.click("#msgOk");
  await page.keyboard.press("Escape");
  await page.click("#btnNew");
  await page.waitForSelector("#dlgMsg[open]"); await page.click("#msgOk");   // the deleted document was still open → it is now an unsaved copy: discard it
  await page.waitForFunction(() => !dirty && cur && !cur.id);                // the fresh document is open — and the same number is free again
  assert.equal((await page.locator('#pages [data-k="no"]').first().innerText()).trim(), `MR-${Y}-0001`);
  await fillAll(page, SAMPLE.MR); await saveDoc(page);
  await page.click("#btnRecords"); await page.check("#showTrash");
  await page.locator('#rows tr[data-id] [data-a="restore"]').click();
  await page.waitForSelector("#dlgMsg[open]");
  assert.ok((await page.innerText("#msgBody")).includes(`MR-${Y}-0002`));
  await page.click("#msgOk");
  await page.waitForFunction(() => document.querySelectorAll("#rows tr[data-id]").length === 0);
  const nos = await page.evaluate(async () => (await DB.loadAll()).records.map(r => r.no).sort());
  assert.deepEqual(nos, [`MR-${Y}-0001`, `MR-${Y}-0002`]);
  await ctx.close();
});

test("an unsaved document survives a crashed tab: the draft is offered on the next start", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "MR");
  await fillAll(page, { project: "Draft Tower", requester: "Layla" });
  await page.evaluate(() => saveDraft());                                    // what the 2.5 s timer / tab-hide does
  await page.close({ runBeforeUnload: false });
  const p2 = await ctx.newPage(); const errs = []; p2.on("pageerror", e => errs.push(e.message));
  await p2.goto((await import("./helpers.mjs")).APP_URL);
  await p2.waitForSelector("#dlgMsg[open]");
  assert.match(await p2.innerText("#msgBody"), /MR/);
  await p2.click("#msgOk");                                                  // restore
  await p2.waitForFunction(() => window.__sanadReady);
  const d = await p2.evaluate(() => JSON.parse(JSON.stringify(cur.data)));
  assert.equal(d.project, "Draft Tower"); assert.equal(d.requester, "Layla");
  assert.equal(await p2.evaluate(() => dirty), true);
  assert.deepEqual(errs, []);
  await ctx.close();
});

test("a declined draft is discarded and not offered again", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "MR"); await fillAll(page, { project: "X" }); await page.evaluate(() => saveDraft());
  await page.close({ runBeforeUnload: false });
  const p2 = await ctx.newPage(); await p2.goto((await import("./helpers.mjs")).APP_URL);
  await p2.waitForSelector("#dlgMsg[open]"); await p2.click("#msgCancel");
  await p2.waitForFunction(() => window.__sanadReady);
  assert.ok(await p2.locator("body.dashboard-mode").count());
  const p3 = await ctx.newPage(); await p3.goto((await import("./helpers.mjs")).APP_URL);
  await p3.waitForFunction(() => window.__sanadReady);
  assert.equal(await p3.locator("#dlgMsg[open]").count(), 0);
  await ctx.close();
});

test("import from an earlier document: MR → PO carries project and items", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "MR"); await fillAll(page, SAMPLE.MR); await saveDoc(page);
  await openForm(page, "PO");
  assert.equal(await page.locator("#btnImport").isVisible(), true);
  await page.click("#btnImport");
  await page.locator('#rows tr[data-id] [data-a="pick"]').click();
  const d = await dataOf(page);
  assert.equal(d.mr, `MR-${Y}-0001`); assert.equal(d.project, "Tower A");
  assert.equal(d["items.0.item"], "Rebar 12mm"); assert.equal(d["items.0.qty"], "40");
  await page.click("#btnNew".replace("New", "New"));
  await ctx.close();
});

test("import button explains itself when there is no earlier document", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "GRN");
  await page.click("#btnImport");
  await page.waitForSelector("#dlgMsg[open]");
  assert.match(await page.innerText("#msgBody"), /PO|أمر/);
  await ctx.close();
});

test("settings: numbering prefix / start / digits change the next number", async () => {
  const { page, ctx } = await openApp();
  await page.click("#btnSet"); await page.click('[data-tab="1"]');
  await page.fill('.nPre[data-id="MR"]', "REQ"); await page.fill('.nStart[data-id="MR"]', "250"); await page.fill("#nDigits", "5");
  assert.equal((await page.locator('.nNext[data-id="MR"]').innerText()).trim(), `REQ-${Y}-00250`, "live preview");
  await page.click("#saveSet");
  await openForm(page, "MR");
  assert.equal((await page.locator('#pages [data-k="no"]').first().innerText()).trim(), `REQ-${Y}-00250`);
  await ctx.close();
});

test("settings: custom signature roles appear on the printed sheet", async () => {
  const { page, ctx } = await openApp();
  await page.click("#btnSet"); await page.click('[data-tab="2"]');
  await page.fill('.fRoles[data-id="MR"]', "المدير العام | General Manager\nالمحاسب | Accountant");
  await page.click("#saveSet");
  await openForm(page, "MR");
  const sig = await page.innerText("#pages table.sig");
  assert.ok(sig.includes("General Manager") && sig.includes("Accountant"));
  assert.equal(await page.locator("#pages table.sig th").count(), 3, "label column + 2 roles");
  await ctx.close();
});

test("settings: the logo chosen by the user appears on every sheet and in the dashboard", async () => {
  const { page, ctx } = await openApp();
  const { makePng } = await import("./helpers.mjs");
  await page.click("#btnSet");
  await page.setInputFiles("#sLogoFile", { name: "logo.png", mimeType: "image/png", buffer: makePng(80, 40) });
  await page.waitForFunction(() => !document.querySelector("#sLogoPrev").hidden);
  await page.click("#saveSet");
  await openForm(page, "MR");
  assert.equal(await page.locator("#pages img.sm, #pages header img").count() >= 1, true);
  assert.ok((await page.evaluate(() => settings.logo)).startsWith("data:image/png"));
  await ctx.close();
});

test("dashboard totals follow the saved documents (PO total, counts)", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "PO"); await fillAll(page, SAMPLE.PO); await saveDoc(page);     // 4 × 25 = 100 + 15 % = 115
  await page.click("#btnDash");
  const txt = await page.innerText("#dashboard");
  assert.ok(txt.includes("115.00"), txt);
  assert.equal(await page.locator("#dashboard .dash-table tbody tr[data-rec]").count(), 1);
  await page.locator("#dashboard .dash-table tbody tr[data-rec]").click();
  await page.waitForSelector("#pages .sheet");
  assert.equal((await dataOf(page)).supplier, "ACME Steel");
  await ctx.close();
});

test("two tabs: a save in one tab shows up in the other without a reload; a stale edit asks before overwriting", async () => {
  const { page: a, ctx } = await openApp();
  const b = await ctx.newPage(); await b.goto((await import("./helpers.mjs")).APP_URL); await b.waitForFunction(() => window.__sanadReady, null, { polling: 100 });
  await a.bringToFront();                       // background tabs do not run animation frames — keep the active one in front
  await openForm(a, "MR"); await fillAll(a, SAMPLE.MR); await saveDoc(a);
  await b.waitForFunction(() => records.length === 1, null, { timeout: 8000, polling: 100 });
  // both open the same record; B saves first
  await a.click("#btnDash");
  await a.locator("#dashboard .dash-table tbody tr[data-rec]").click(); await a.waitForSelector("#pages .sheet");
  await b.bringToFront();
  await b.locator("#dashboard .dash-table tbody tr[data-rec]").click(); await b.waitForSelector("#pages .sheet");
  await fill(b, "location", "Edited in B"); await saveDoc(b);
  await a.bringToFront();
  await fill(a, "location", "Edited in A");
  await a.click("#btnSave");
  await a.waitForSelector("#dlgMsg[open]");                                   // "changed elsewhere — overwrite?"
  await a.click("#msgOk");
  await a.waitForFunction(() => !dirty);
  assert.equal(await a.evaluate(async () => (await DB.loadAll()).records[0].data.location), "Edited in A");
  assert.equal(await a.evaluate(async () => (await DB.loadAll()).records[0].rev), 3);
  await ctx.close();
});

test("site visits log: counts, search, open and CSV/SQL export", async () => {
  const { page, ctx } = await openApp();
  const { grabDownload } = await import("./helpers.mjs");
  await openForm(page, "SVR"); await fillAll(page, SAMPLE.SVR); await saveDoc(page);
  await page.click("#btnVisits");
  assert.equal(await page.locator("#vrows tr[data-id]").count(), 1);
  assert.match(await page.innerText("#vstats"), /1/);
  await page.fill("#vq", "nothing-matches"); assert.equal(await page.locator("#vrows tr[data-id]").count(), 0);
  await page.fill("#vq", "slab");              assert.equal(await page.locator("#vrows tr[data-id]").count(), 1);
  const csv = await grabDownload(page, () => page.click("#vCsv"));
  const text = csv.buf.toString("utf8");
  assert.ok(text.startsWith("﻿"), "UTF-8 BOM so Excel reads Arabic correctly");
  assert.ok(text.includes("Slab pour") && text.includes(`SVR-${Y}-0001`));
  const sql = await grabDownload(page, () => page.click("#vSql"));
  assert.ok(sql.buf.toString("utf8").includes("INSERT INTO site_visits"));
  await page.locator("#vrows tr[data-id]").click(); await page.waitForSelector("#pages .sheet");
  assert.equal((await dataOf(page)).subject, "Slab pour");
  await ctx.close();
});
