// The save lifecycle under stress: concurrent saves, typing while a save runs, deleting the open document, the crash-recovery
// prompt, and settings files that are wrong or hostile. These are the situations where data used to be lost silently.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { openApp, closeBrowser, openForm, fillAll, saveDoc, skipSetup, SAMPLE } from "./helpers.mjs";

after(closeBrowser);

const photoObj = id => `{ id: ${JSON.stringify(id)}, blob: new Blob(["pixel-${id}"], { type: "image/png" }), url: "", w: 4, h: 3, mime: "image/png", size: 8, isNew: true }`;
const addPhoto = (page, id) => page.evaluate(`(() => { cur.photos.push(${photoObj(id)}); syncPhotoIds(); setDirty(true); })()`);
const rowsOf = page => page.evaluate(async () => { const a = await DB.loadAll(); return { records: a.records.map(r => ({ id: r.id, rev: r.rev, project: r.data.project, photos: r.data.photos || [] })), trash: a.trash.map(r => r.id) }; });
const photoIds = page => page.evaluate(async () => (await DB.exportAll()).photos.map(p => p.id).sort());

test("two saves at once are one save: one record, revision 1, no false 'changed elsewhere' message", async () => {
  const { page, ctx, errors } = await openApp();
  await openForm(page, "MR"); await fillAll(page, SAMPLE.MR);
  const out = await page.evaluate(async () => { const a = await Promise.all([save(), save(), save()]); return { a, dialog: document.querySelector("#dlgMsg").open }; });
  assert.deepEqual(out.a, [true, true, true]); assert.equal(out.dialog, false, "no message box appeared");
  const { records } = await rowsOf(page);
  assert.equal(records.length, 1); assert.equal(records[0].rev, 1);
  assert.deepEqual(errors, []); await ctx.close();
});

test("text typed (and a photo added) while a save is running is NOT reported as saved — it is saved by the next save", async () => {
  const { page, ctx, errors } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, SAMPLE.SVR);
  await page.evaluate(() => {   // simulate the person typing / adding a photo in the middle of the write
    const real = DB.saveRecord.bind(DB);
    window.__restore = () => { DB.saveRecord = real; };
    DB.saveRecord = async (...a) => { const r = await real(...a); cur.data.subject = "TYPED-DURING-SAVE"; cur.photos.push({ id: "late1", blob: new Blob(["late"], { type: "image/png" }), url: "", w: 2, h: 2, mime: "image/png", size: 4, isNew: true }); syncPhotoIds(); setDirty(true); return r; };
  });
  await page.evaluate(() => save());
  const mid = await page.evaluate(() => ({ dirty, state: document.querySelector("#state").className, late: cur.photos.find(p => p.id === "late1").isNew, orig: cur.origPhotoIds }));
  assert.equal(mid.dirty, true, "the document is still marked unsaved");
  assert.equal(mid.state, "warn", "the screen says so too");
  assert.equal(mid.late, true, "the late photo is still waiting to be written");
  assert.ok(!mid.orig.includes("late1"));
  const first = await rowsOf(page);
  assert.notEqual(first.records[0].project, undefined);
  assert.ok(!(await photoIds(page)).includes("late1"), "the late photo is not in the database yet");
  assert.notEqual((await page.evaluate(async () => (await DB.getRecord(cur.id)).data.subject)), "TYPED-DURING-SAVE", "the database does not have the late text");
  await page.evaluate(() => window.__restore());
  await saveDoc(page);
  assert.equal(await page.evaluate(async () => (await DB.getRecord(cur.id)).data.subject), "TYPED-DURING-SAVE");
  assert.ok((await photoIds(page)).includes("late1"), "now the photo is stored");
  assert.equal(await page.evaluate(() => dirty), false);
  assert.deepEqual(errors, []); await ctx.close();
});

test("after a save the in-memory list does not share the object being edited (discarding edits really discards them)", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "MR"); await fillAll(page, SAMPLE.MR); await saveDoc(page);
  const out = await page.evaluate(() => { cur.data.project = "EDIT-NOT-SAVED"; return records.find(r => r.id === cur.id).data.project; });
  assert.equal(out, SAMPLE.MR.project, "typing does not change the saved copy the dashboard and exports read");
  await ctx.close();
});

test("deleting the open document and saving it again keeps its photos (they used to vanish when the trash was emptied)", async () => {
  const { page, ctx, errors } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, SAMPLE.SVR); await addPhoto(page, "keep1"); await addPhoto(page, "keep2");
  await saveDoc(page);
  const before = (await rowsOf(page)).records[0];
  assert.deepEqual(before.photos.sort(), ["keep1", "keep2"]);
  // delete it from the Records list while it is open
  await page.click("#btnRecords"); await page.waitForSelector("#dlg[open]");
  await page.click('#rows button[data-a="del"]'); await page.waitForSelector("#dlgMsg[open]"); await page.click("#msgOk");
  await page.waitForFunction(() => !document.querySelector("#dlgMsg").open);
  await page.keyboard.press("Escape");
  assert.equal((await rowsOf(page)).records.length, 0, "it is in the trash");
  // save it again → a NEW record, with its photos stored again under new ids
  await saveDoc(page);
  const mid = await rowsOf(page);
  assert.equal(mid.records.length, 1); assert.notEqual(mid.records[0].id, before.id, "a new record");
  assert.equal(mid.records[0].photos.length, 2);
  assert.ok(mid.records[0].photos.every(id => !["keep1", "keep2"].includes(id)), "the copies have their own ids");
  // emptying the trash must not touch the new document's photos
  await page.evaluate(() => DB.purgeTrash(null));
  const after = await page.evaluate(async () => { const r = (await DB.loadAll()).records[0]; return { got: (await DB.getPhotos(r.data.photos)).length, verify: await DB.verify() }; });
  assert.equal(after.got, 2, "both photos survived the purge");
  assert.equal(after.verify.ok, true); assert.equal(after.verify.missingPhotos.length, 0);
  assert.deepEqual(errors, []); await ctx.close();
});

test("crash-recovery prompt: Esc means 'decide later' (the draft is kept); only the Discard button deletes it", async () => {
  const { page, ctx, errors } = await openApp();
  await openForm(page, "MR"); await fillAll(page, SAMPLE.MR);
  await page.evaluate(() => saveDraft());
  assert.ok(await page.evaluate(async () => !!(await DB.meta("draft", null))), "a draft exists");
  await page.reload(); await page.waitForSelector("#dlgMsg[open]");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__sanadReady === true);
  assert.ok(await page.evaluate(async () => !!(await DB.meta("draft", null))), "Esc did not throw the draft away");
  await page.reload(); await page.waitForSelector("#dlgMsg[open]");
  await page.click("#msgCancel");                                  // the explicit "Discard" button
  await page.waitForFunction(() => window.__sanadReady === true);
  assert.equal(await page.evaluate(async () => await DB.meta("draft", null)), null, "Discard deletes it");
  assert.deepEqual(errors, []); await ctx.close();
});

test("a settings file that is not a settings file (a saved document, {}, text) is refused and changes nothing", async () => {
  const { page, ctx } = await openApp();
  await page.click("#btnSet"); await page.click('.tabs [data-tab="4"]');
  await page.evaluate(() => { settings.company = "Keep Me Ltd"; saveSettings(); });
  for (const body of ['{"id":"r1","form":"MR","no":"MR-1","project":"P","data":{}}', "{}", "[]", "just text", '{"records":[],"company":"x"}']) {
    await page.setInputFiles("#sSetFile", { name: "x.json", mimeType: "application/json", buffer: Buffer.from(body) });
    await page.waitForSelector("#dlgMsg[open]"); await page.click("#msgOk"); await page.waitForFunction(() => !document.querySelector("#dlgMsg").open);
    assert.equal(await page.evaluate(() => settings.company), "Keep Me Ltd", "settings untouched after: " + body);
  }
  const good = JSON.stringify({ app: "sanad-settings", settings: { company: "New Co" } });
  await page.setInputFiles("#sSetFile", { name: "s.json", mimeType: "application/json", buffer: Buffer.from(good) });
  await page.waitForFunction(() => settings.company === "New Co");
  await ctx.close();
});

test("hostile or broken settings in the browser's storage never stop the app from starting", async () => {
  const { page, ctx, errors } = await openApp();
  for (const bad of ['{"forms":null}', '{"forms":{"PO":{"roles":5}}}', '{"num":{"forms":null}}', '{"num":5,"out":"x","projects":7}', '{"logo":"https://tracker.example/p.png"}', "[1,2]", "not json"]) {
    await page.evaluate(b => localStorage.setItem("fs_settings_v1", b), bad);
    await page.reload(); await skipSetup(page);
    await page.click("#btnDash"); await page.waitForSelector("#dashboard:not([hidden])");
    for (const id of ["MR", "PO", "SVR"]) { await openForm(page, id); assert.ok(await page.locator("#pages .sheet").count() >= 1, `${id} renders after ${bad}`); }
    assert.equal(await page.evaluate(() => settings.logo), "", "no remote logo");
  }
  assert.deepEqual(errors.filter(e => !/JSON|Unexpected token/i.test(e)), []);
  await ctx.close();
});

test("restoring a backup brings back a photo the database has lost, and leaves a healthy one alone", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "SVR"); await fillAll(page, SAMPLE.SVR); await addPhoto(page, "h1"); await addPhoto(page, "h2"); await saveDoc(page);
  const backup = await page.evaluate(async () => { const all = await DB.exportAll(), keep = {}; for (const p of all.photos) keep[p.id] = await blobToDataUrl(p.blob); return keep; });
  assert.equal(Object.keys(backup).length, 2);
  await page.evaluate(async () => { const r = await DB.getRecord(cur.id); await DB.saveRecord(r, { expectRev: r.rev, photoDels: ["h1"] }); });
  assert.ok(!(await photoIds(page)).includes("h1"), "the database lost h1");
  const res = await page.evaluate(async b => {
    const r = (await DB.loadAll()).records[0];
    return DB.importBatch({ records: [{ ...r, updated: "2000-01-01T00:00:00.000Z" }], photos: [{ id: "h1", recId: r.id, mime: "image/png", w: 4, h: 3, size: 8, blob: dataUrlToBlob(b.h1) }, { id: "h2", recId: r.id, mime: "image/png", w: 4, h: 3, size: 8, blob: dataUrlToBlob(b.h2) }] }, "restore");
  }, backup);
  assert.equal(res.healed, 1); assert.deepEqual(await photoIds(page), ["h1", "h2"]);
  await ctx.close();
});

test("a failed delete in the Records list is reported to the person, not swallowed", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "MR"); await fillAll(page, SAMPLE.MR); await saveDoc(page);
  await page.evaluate(() => { DB.deleteRecord = async () => { throw new Error("disk is full (simulated)"); }; });
  await page.click("#btnRecords"); await page.waitForSelector("#dlg[open]");
  await page.click('#rows button[data-a="del"]'); await page.waitForSelector("#dlgMsg[open]"); await page.click("#msgOk");
  await page.waitForFunction(() => document.querySelector("#dlgMsg").open && /disk is full/.test(document.querySelector("#msgBody").textContent), null, { timeout: 10000 });
  assert.match(await page.innerText("#msgBody"), /could not be completed|تعذّر/, "the message says what happened");
  await ctx.close();
});
