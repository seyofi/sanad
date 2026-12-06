// Data safety through the real UI: backup file, restore, tamper detection, imports from the earlier version,
// database health + repair, erase-everything, SQL export. Every test starts from an empty browser profile.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { openApp, closeBrowser, openForm, fillAll, dataOf, saveDoc, grabDownload, pngFile, makePng, tmp, SAMPLE } from "./helpers.mjs";

after(closeBrowser);

/** After clicking a message box: it closed, or the next queued box (different text) took its place. */
const settled = (page, prev) => page.waitForFunction(p => { const d = document.querySelector("#dlgMsg"); return !d.open || document.querySelector("#msgBody").textContent !== p; }, prev, { polling: 50, timeout: 15000 });
/** Open Settings on its "Data" tab (the last one). */
async function settingsData(page) { await page.click("#btnSet"); await page.click('#dlgSet [data-tab="4"], .tabs [data-tab="4"]'); }
/** Answer the next message box: waits for it, returns its text, clicks OK (or Cancel), waits until it is gone. */
async function answer(page, which = "ok") {
  await page.waitForSelector("#dlgMsg[open]", { timeout: 15000 });
  const text = await page.innerText("#msgBody");
  await page.click(which === "cancel" ? "#msgCancel" : "#msgOk");
  await settled(page, text);
  return text;
}
const stored = page => page.evaluate(async () => { const r = await DB.loadAll(); const ph = await DB.exportAll(); return { records: r.records, trash: r.trash, photos: ph.photos.map(p => ({ id: p.id, recId: p.recId, size: p.size })) }; });
const brief = recs => recs.map(r => ({ form: r.form, no: r.no, data: r.data })).sort((a, b) => (a.no || "").localeCompare(b.no || ""));

/** MR + PO + SVR (with two photos), all saved. */
async function seed(page) {
  await openForm(page, "MR"); await fillAll(page, SAMPLE.MR); await saveDoc(page);
  await openForm(page, "PO"); await fillAll(page, SAMPLE.PO); await saveDoc(page);
  await openForm(page, "SVR"); await fillAll(page, SAMPLE.SVR);
  await page.setInputFiles("#photoFile", [pngFile("a.png", 0), pngFile("b.png", 1)]);
  await page.waitForFunction(() => document.querySelectorAll("#pages .photo-card").length === 2, null, { timeout: 30000, polling: 100 });
  await saveDoc(page);
}
const makeBackup = async page => { const f = await grabDownload(page, () => page.click("#btnBackup")); return { ...f, text: f.buf.toString("utf8"), json: JSON.parse(f.buf.toString("utf8")) }; };
async function restoreInto(page, file, { settings = "cancel" } = {}) {
  await page.setInputFiles("#file", file);
  const msgs = [];
  for (let i = 0; i < 4; i++) {
    const open = await page.waitForSelector("#dlgMsg[open]", { timeout: 8000 }).then(() => true).catch(() => false);
    if (!open) break;
    const hasCancel = await page.locator("#msgCancel").isVisible();
    const text = await page.innerText("#msgBody");
    msgs.push(text);
    await page.click(hasCancel && settings === "cancel" ? "#msgCancel" : "#msgOk");
    await settled(page, text);
    if (!hasCancel) break;                       // the final report has only OK
  }
  return msgs;
}

test("backup: one self-describing JSON file with every document, the photos and a valid checksum", async () => {
  const { page, ctx, errors } = await openApp();
  await seed(page);
  const bk = await makeBackup(page);
  assert.match(bk.name, /^sanad-backup_\d{4}-\d{2}-\d{2}\.json$/);
  assert.equal(bk.json.app, "sanad"); assert.equal(bk.json.v, 2);
  assert.equal(bk.json.records.length, 3);
  assert.equal(bk.json.photos.length, 2);
  assert.ok(bk.json.photos.every(p => /^data:image\/(png|jpeg);base64,/.test(p.data)), "photos are inside the file");
  assert.ok(typeof bk.json.checksum === "string" && bk.json.checksum.length >= 8);
  assert.equal(await page.evaluate(t => verifyBackupText(t), bk.text), true, "the checksum verifies");
  assert.ok(await page.locator("#bk").innerText(), "the 'last backup' line is updated");
  assert.match(await page.locator("#bk").innerText(), /\d{4}-\d{2}-\d{2}/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("restore: a backup rebuilds the whole database in a brand-new browser profile, photos included", async () => {
  const a = await openApp(); await seed(a.page);
  const before = await stored(a.page), bk = await makeBackup(a.page); await a.ctx.close();
  const b = await openApp();
  assert.equal((await stored(b.page)).records.length, 0, "the second profile starts empty");
  const msgs = await restoreInto(b.page, bk.path);
  assert.ok(msgs.length >= 1, "a report is shown");
  const after = await stored(b.page);
  assert.deepEqual(brief(after.records), brief(before.records), "documents are identical");
  assert.deepEqual(after.photos.map(p => p.size).sort(), before.photos.map(p => p.size).sort(), "photos are identical");
  // the restored report really shows its photos
  await b.page.evaluate(() => openRecordById(records.find(r => r.form === "SVR").id));
  await b.page.waitForFunction(() => document.querySelectorAll("#pages .photo-card").length === 2, null, { polling: 100, timeout: 15000 });
  assert.deepEqual(b.errors, []);
  await b.ctx.close();
});

test("restore twice is harmless: nothing is duplicated and nothing changes", async () => {
  const a = await openApp(); await seed(a.page); const bk = await makeBackup(a.page); await a.ctx.close();
  const b = await openApp();
  await restoreInto(b.page, bk.path);
  const once = await stored(b.page);
  await restoreInto(b.page, bk.path);
  const twice = await stored(b.page);
  assert.equal(twice.records.length, 3);
  assert.equal(twice.photos.length, 2);
  assert.deepEqual(twice.records.map(r => [r.id, r.rev]).sort(), once.records.map(r => [r.id, r.rev]).sort(), "revisions did not move");
  await b.ctx.close();
});

test("restore never overwrites a newer document with an older copy", async () => {
  const { page, ctx } = await openApp();
  await seed(page);
  const bk = await makeBackup(page);
  await openForm(page, "PO"); await page.evaluate(id => openRecordById(id), await page.evaluate(() => records.find(r => r.form === "PO").id));
  await page.waitForSelector("#pages .sheet");
  await page.evaluate(() => { cur.data.supplier = "Edited after the backup"; setDirty(true); });
  await saveDoc(page);
  await restoreInto(page, bk.path);
  const po = (await stored(page)).records.find(r => r.form === "PO");
  assert.equal(po.data.supplier, "Edited after the backup", "the newer edit survived the restore");
  await ctx.close();
});

test("a damaged backup is detected: the user is warned and can refuse; nothing is imported on refusal", async () => {
  const a = await openApp(); await seed(a.page); const bk = await makeBackup(a.page); await a.ctx.close();
  const damaged = tmp(`damaged-${Date.now()}.json`);
  assert.ok(bk.text.includes("Tower A"));
  fs.writeFileSync(damaged, bk.text.replace("Tower A", "Tower Z"));            // content changed, checksum not
  const b = await openApp();
  assert.equal(await b.page.evaluate(t => verifyBackupText(t), fs.readFileSync(damaged, "utf8")), false);
  await b.page.setInputFiles("#file", damaged);
  const warning = await answer(b.page, "cancel");
  assert.ok(warning.length > 20, "a warning is shown: " + warning);
  assert.equal((await stored(b.page)).records.length, 0, "refusing imports nothing");
  // choosing to continue anyway imports it
  await b.page.setInputFiles("#file", damaged);
  await answer(b.page, "ok");                  // "continue anyway"
  await answer(b.page, "cancel");              // keep the current settings
  await answer(b.page);                        // the report
  assert.equal((await stored(b.page)).records.length, 3, "continuing anyway imports the documents");
  assert.equal((await stored(b.page)).records.find(r => r.form === "MR").data.project, "Tower Z", "the file's (altered) content is what was imported");
  await b.ctx.close();
});

test("files that are not backups are rejected with a clear message and change nothing", async () => {
  const { page, ctx } = await openApp();
  await seed(page);
  const n = (await stored(page)).records.length;
  const garbage = tmp(`garbage-${Date.now()}.json`), other = tmp(`other-${Date.now()}.json`), cut = tmp(`cut-${Date.now()}.json`);
  fs.writeFileSync(garbage, "this is not json {{{");
  fs.writeFileSync(other, JSON.stringify({ hello: "world", records: [1, 2, 3] }));
  const bk = await makeBackup(page); fs.writeFileSync(cut, bk.text.slice(0, Math.floor(bk.text.length / 2)));
  for (const f of [garbage, other, cut]) {
    await page.setInputFiles("#file", f);
    const msg = await answer(page);
    assert.ok(msg.length > 10, `explains the problem for ${f}: ${msg}`);
    assert.equal((await stored(page)).records.length, n, "nothing changed");
  }
  await ctx.close();
});

test("an earlier-version backup (forms-system) with inline photos is imported and the photos land in the photo store", async () => {
  const { page, ctx } = await openApp();
  const photo = "data:image/png;base64," + makePng(40, 30).toString("base64");
  const old = { app: "forms-system", v: 1, settings: { company: "Old Co" }, records: [
    { id: "legacy_1", form: "MR", no: "MR-2020-0001", date: "2020-02-03", data: { project: "Old project", no: "MR-2020-0001", photos: [] }, updated: "2020-02-03T10:00:00.000Z" },
    { id: "legacy_2", form: "SVR", no: "SVR-2020-0001", date: "2020-02-04", data: { project: "Old site", no: "SVR-2020-0001", photos: [photo, photo] }, updated: "2020-02-04T10:00:00.000Z" },
    { id: "bad id!", form: "MR", data: {} }, { id: "legacy_3", form: "NOPE", data: {} }] };
  const f = tmp(`old-${Date.now()}.json`); fs.writeFileSync(f, JSON.stringify(old));
  const msgs = await restoreInto(page, f);
  const s = await stored(page);
  assert.deepEqual(s.records.map(r => r.id).sort(), ["legacy_1", "legacy_2"], "valid documents imported; invalid ones skipped");
  assert.equal(s.photos.length, 2, "inline photos became real photo records");
  assert.ok(msgs.at(-1).length > 10, "the report mentions what was skipped");
  const svr = s.records.find(r => r.id === "legacy_2");
  assert.equal(svr.data.photos.length, 2); assert.ok(svr.data.photos.every(id => typeof id === "string" && !id.startsWith("data:")));
  await ctx.close();
});

test("documents saved by the earlier version (browser storage) are offered for import at start-up and imported on yes", async () => {
  const { page, ctx } = await openApp();
  await page.evaluate(() => localStorage.setItem("fs_records_v1", JSON.stringify([
    { id: "ls_1", form: "PO", no: "PO-2019-0007", date: "2019-05-05", data: { project: "From storage", supplier: "S", no: "PO-2019-0007" }, updated: "2019-05-05T10:00:00.000Z" },
    { id: "ls_2", form: "GRN", no: "GRN-2019-0001", date: "2019-05-06", data: { project: "From storage 2", no: "GRN-2019-0001" }, updated: "2019-05-06T10:00:00.000Z" }])));
  await page.reload();
  const ask = await answer(page);              // "N documents were found from the earlier version — import?"
  assert.match(ask, /2/);
  await answer(page);                          // "done"
  await page.waitForFunction(() => window.__sanadReady === true, null, { timeout: 15000 });
  assert.deepEqual((await stored(page)).records.map(r => r.id).sort(), ["ls_1", "ls_2"]);
  // the question is not asked again
  await page.reload(); await page.waitForFunction(() => window.__sanadReady === true, null, { timeout: 15000 });
  assert.equal(await page.locator("#dlgMsg[open]").count(), 0);
  assert.equal((await stored(page)).records.length, 2, "no duplicates after a second start");
  await ctx.close();
});

test("declining the start-up import keeps the old data in place; it can still be imported later from Settings", async () => {
  const { page, ctx } = await openApp();
  await page.evaluate(() => localStorage.setItem("fs_records_v1", JSON.stringify([{ id: "ls_9", form: "MR", no: "MR-2018-0003", date: "2018-01-01", data: { project: "Later", no: "MR-2018-0003" }, updated: "2018-01-01T10:00:00.000Z" }])));
  await page.reload();
  await answer(page, "cancel");
  await page.waitForFunction(() => window.__sanadReady === true, null, { timeout: 15000 });
  assert.equal((await stored(page)).records.length, 0);
  assert.ok(await page.evaluate(() => !!localStorage.getItem("fs_records_v1")), "the old data is untouched");
  await settingsData(page); await page.click("#sMigrate");
  await answer(page); await answer(page);
  assert.deepEqual((await stored(page)).records.map(r => r.id), ["ls_9"]);
  await ctx.close();
});

test("database health: a clean database reports OK with correct counts", async () => {
  const { page, ctx } = await openApp();
  await seed(page);
  await page.click("#btnDb");
  await page.waitForSelector("#dlgDb[open] .dbstat.good");
  const txt = await page.innerText("#dbBody");
  assert.match(txt, /3/); assert.match(txt, /2/);
  assert.equal(await page.locator('#dbBody [data-dbact="repair"]').isDisabled(), true, "nothing to repair");
  await ctx.close();
});

test("database health: orphan photos and dangling photo references are found and repaired", async () => {
  const { page, ctx } = await openApp();
  await seed(page);
  // damage the database behind the app's back
  await page.evaluate(() => new Promise((res, rej) => {
    const rq = indexedDB.open("sanad_db");
    rq.onerror = () => rej(rq.error);
    rq.onsuccess = () => {
      const db = rq.result, tx = db.transaction(["photos", "records"], "readwrite");
      tx.objectStore("photos").put({ id: "p_orphan", recId: "no-such-document", mime: "image/png", w: 1, h: 1, size: 3, blob: new Blob(["abc"], { type: "image/png" }) });
      const rs = tx.objectStore("records"), g = rs.getAll();
      g.onsuccess = () => { const svr = g.result.find(r => r.form === "SVR"); svr.data.photos = [...svr.data.photos, "p_missing"]; rs.put(svr); };
      tx.oncomplete = () => { db.close(); res(); }; tx.onerror = () => rej(tx.error);
    };
  }));
  await page.click("#btnDb");
  await page.waitForSelector("#dlgDb[open] .dbstat.bad");
  const issues = await page.innerText("#dbBody .dbstat");
  assert.ok(/1/.test(issues) && issues.length > 20, issues);
  await page.click('#dbBody [data-dbact="repair"]');
  await page.waitForSelector("#dlgDb[open] .dbstat.good");
  const s = await stored(page);
  assert.ok(!s.photos.some(p => p.id === "p_orphan"), "the orphan photo is gone");
  assert.ok(!s.records.find(r => r.form === "SVR").data.photos.includes("p_missing"), "the dangling reference is gone");
  assert.equal(s.photos.length, 2, "the real photos are untouched");
  await ctx.close();
});

test("the activity log lists saves, and the SQL export loads into a real SQL database", async () => {
  const { page, ctx } = await openApp();
  await seed(page);
  await page.click("#btnDb"); await page.waitForSelector("#dlgDb[open] .dbstat");
  assert.ok(await page.locator("#dbBody .log tbody tr").count() >= 3, "one log line per save");
  const sql = await grabDownload(page, () => page.click('#dbBody [data-dbact="sql"]'));
  assert.ok(sql.name.endsWith(".sql"));
  const db = new DatabaseSync(":memory:"); db.exec(sql.buf.toString("utf8"));
  assert.equal(db.prepare("SELECT count(*) AS n FROM documents").get().n, 3);
  assert.equal(db.prepare("SELECT count(*) AS n FROM site_visits").get().n, 1);
  assert.equal(db.prepare("SELECT project FROM site_visits").get().project, "Tower A");
  db.close();
  await ctx.close();
});

test("erase everything: needs two confirmations, empties documents/photos/trash, keeps the settings", async () => {
  const { page, ctx } = await openApp();
  await seed(page);
  await page.click("#btnSet");
  await page.fill("#sCompany", "My Company"); await page.click("#saveSet");
  await settingsData(page); await page.click("#sErase");
  await answer(page, "cancel");                                            // first prompt: cancel → nothing happens
  assert.equal((await stored(page)).records.length, 3);
  await settingsData(page); await page.click("#sErase");
  await answer(page); await answer(page, "cancel");                        // second prompt: cancel → nothing happens
  assert.equal((await stored(page)).records.length, 3);
  await settingsData(page); await page.click("#sErase");
  await answer(page); await answer(page);
  await page.waitForFunction(() => records.length === 0, null, { polling: 100 });
  const s = await stored(page);
  assert.equal(s.records.length, 0); assert.equal(s.trash.length, 0); assert.equal(s.photos.length, 0);
  assert.equal(await page.evaluate(() => settings.company), "My Company", "settings are kept");
  await ctx.close();
});

test("a document deleted by mistake can still be recovered from the trash, and survives a backup/restore round trip", async () => {
  const a = await openApp(); await seed(a.page);
  await a.page.evaluate(() => DB.deleteRecord(records.find(r => r.form === "MR").id).then(() => reloadCache()));
  const bk = await makeBackup(a.page); assert.equal(bk.json.records.length, 2); assert.equal(bk.json.trash.length, 1);
  await a.ctx.close();
  const b = await openApp(); await restoreInto(b.page, bk.path);
  const s = await stored(b.page);
  assert.equal(s.records.length, 2); assert.equal(s.trash.length, 1, "the trash came back too");
  await b.ctx.close();
});
