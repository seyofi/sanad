// Database layer (IndexedDB) — run against fake-indexeddb, which implements the real transaction/constraint semantics.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load, LOGIC, plain } from "./load.mjs";

class Image { set src(_v) { setTimeout(() => { this.naturalWidth = 640; this.naturalHeight = 480; this.onload && this.onload(); }, 0); } }
class FileReader {
  readAsDataURL(b) {
    b.arrayBuffer().then(buf => { this.result = `data:${b.type};base64,` + Buffer.from(buf).toString("base64"); this.onload(); }, e => { this.error = e; this.onerror(); });
  }
}
const env = { atob, btoa, Image, FileReader };

async function fresh() { const L = await load(LOGIC, env); return { L, DB: L.get("DB") }; }
let n = 0;
const rec = (over = {}) => { const i = ++n, no = `MR-2030-${String(i).padStart(4, "0")}`; return { id: "r" + i, form: "MR", no, date: "2030-01-01", data: { project: "Tower", no }, ...over }; };
const photo = (id, recId, text = "xyz") => ({ id, recId, mime: "image/png", w: 10, h: 10, size: text.length, blob: new Blob([text], { type: "image/png" }) });
const failure = async p => { try { await p; } catch (e) { return e; } return null; };
const ids = list => list.map(r => r.id).sort();

test("saveRecord stores a new record with revision 1, timestamps, project and unique key", async () => {
  const { DB } = await fresh();
  const out = await DB.saveRecord(rec({ id: "a", no: "MR-2030-0001" }));
  assert.equal(out.rev, 1);
  assert.equal(out.noKey, "MR|MR-2030-0001");
  assert.equal(out.project, "Tower");
  assert.ok(out.created && out.updated);
  const all = await DB.loadAll();
  assert.deepEqual(ids(all.records), ["a"]);
  assert.equal(all.trash.length, 0);
  assert.equal((await DB.getRecord("a")).rev, 1);
});

test("updates bump the revision and keep the creation time", async () => {
  const { DB } = await fresh();
  const a = await DB.saveRecord(rec({ id: "a" }));
  await new Promise(r => setTimeout(r, 5));
  const b = await DB.saveRecord({ ...a, data: { ...a.data, project: "Bridge" } }, { expectRev: 1 });
  assert.equal(b.rev, 2); assert.equal(b.project, "Bridge");
  assert.equal(b.created, a.created);
  assert.ok(b.updated > a.updated);
});

test("optimistic concurrency: a stale editor is rejected and nothing is overwritten", async () => {
  const { DB } = await fresh();
  const a = await DB.saveRecord(rec({ id: "a" }));
  await DB.saveRecord({ ...a, data: { ...a.data, project: "Edited in tab 2" } }, { expectRev: 1 });     // other tab
  const e = await failure(DB.saveRecord({ ...a, data: { ...a.data, project: "Edited in tab 1" } }, { expectRev: 1 }));
  assert.equal(e.code, "conflict");
  assert.equal(e.detail.current.rev, 2);
  assert.equal((await DB.getRecord("a")).data.project, "Edited in tab 2");
});

test("saving a 'new' record whose id already exists is a conflict, not a silent overwrite", async () => {
  const { DB } = await fresh();
  await DB.saveRecord(rec({ id: "a" }));
  assert.equal((await failure(DB.saveRecord(rec({ id: "a", no: "MR-2030-9999" })))).code, "conflict");
});

test("editing a record that was deleted elsewhere reports 'gone'", async () => {
  const { DB } = await fresh();
  const a = await DB.saveRecord(rec({ id: "a" }));
  await DB.deleteRecord("a");
  assert.equal((await failure(DB.saveRecord(a, { expectRev: 1 }))).code, "gone");
});

test("document numbers are unique per form — enforced by the database", async () => {
  const { DB } = await fresh();
  await DB.saveRecord(rec({ id: "a", no: "MR-2030-0001" }));
  const e = await failure(DB.saveRecord(rec({ id: "b", no: "MR-2030-0001" })));
  assert.equal(e.code, "duplicate");
  assert.equal(e.detail.current.id, "a");
  await DB.saveRecord(rec({ id: "c", form: "PO", no: "MR-2030-0001" }));      // same text in another form is fine
  assert.equal((await DB.loadAll()).records.length, 2);
});

test("a rejected save is fully rolled back (record, photos and audit entry)", async () => {
  const { DB } = await fresh();
  await DB.saveRecord(rec({ id: "a", no: "MR-2030-0001" }));
  const before = (await DB.auditLog()).length;
  const e = await failure(DB.saveRecord(rec({ id: "b", no: "MR-2030-0001" }), { photoPuts: [photo("p1", "b")] }));
  assert.equal(e.code, "duplicate");
  assert.equal((await DB.getPhotosFor("b")).length, 0, "no orphan photo");
  assert.equal(await DB.getRecord("b"), undefined);
  assert.equal((await DB.auditLog()).length, before, "no audit entry for a failed save");
});

test("documents without a number can coexist (e.g. several authority matrices)", async () => {
  const { DB } = await fresh();
  await DB.saveRecord(rec({ id: "a", form: "AUT", no: "", data: { project: "A" } }));
  await DB.saveRecord(rec({ id: "b", form: "AUT", no: "", data: { project: "B" } }));
  assert.equal((await DB.loadAll()).records.length, 2);
});

test("two simultaneous saves of the same number: exactly one wins", async () => {
  const { DB } = await fresh();
  const res = await Promise.allSettled([DB.saveRecord(rec({ id: "x", no: "MR-2030-0042" })), DB.saveRecord(rec({ id: "y", no: "MR-2030-0042" }))]);
  assert.equal(res.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(res.find(r => r.status === "rejected").reason.code, "duplicate");
  assert.equal((await DB.loadAll()).records.length, 1);
});

test("photos are saved atomically with the record and can be removed", async () => {
  const { DB } = await fresh();
  const a = rec({ id: "a" }); a.data.photos = ["p1", "p2"];
  await DB.saveRecord(a, { photoPuts: [photo("p1", "a", "hello"), photo("p2", "a", "world!")] });
  const got = await DB.getPhotos(["p1", "p2", "nope"]);
  assert.deepEqual(plain(got.map(p => p.id)), ["p1", "p2"]);
  assert.equal(got[0].blob.size, 5);
  assert.equal(await got[1].blob.text(), "world!");
  assert.equal((await DB.getPhotosFor("a")).length, 2);
  const saved = await DB.getRecord("a");
  await DB.saveRecord({ ...saved, data: { ...saved.data, photos: ["p2"] } }, { expectRev: 1, photoDels: ["p1"] });
  assert.deepEqual((await DB.getPhotosFor("a")).map(p => p.id), ["p2"]);
});

test("delete is soft: the record goes to the trash and its number is free again", async () => {
  const { DB } = await fresh();
  await DB.saveRecord(rec({ id: "a", no: "MR-2030-0001" }));
  assert.equal(await DB.deleteRecord("a"), true);
  assert.equal(await DB.deleteRecord("a"), false, "already gone");
  const all = await DB.loadAll();
  assert.equal(all.records.length, 0); assert.equal(all.trash.length, 1);
  assert.ok(all.trash[0].deletedAt);
  await DB.saveRecord(rec({ id: "b", no: "MR-2030-0001" }));          // number reused
  assert.equal((await DB.loadAll()).records.length, 1);
});

test("restore: back from the trash; a reused number must be changed", async () => {
  const { DB } = await fresh();
  await DB.saveRecord(rec({ id: "a", no: "MR-2030-0001" }));
  await DB.deleteRecord("a");
  const r = await DB.restoreRecord("a");
  assert.equal(r.no, "MR-2030-0001"); assert.equal(r.deletedAt, undefined);
  assert.equal((await DB.loadAll()).trash.length, 0);

  await DB.deleteRecord("a");
  await DB.saveRecord(rec({ id: "b", no: "MR-2030-0001" }));
  assert.equal((await failure(DB.restoreRecord("a"))).code, "duplicate");
  const r2 = await DB.restoreRecord("a", "MR-2030-0002");
  assert.equal(r2.no, "MR-2030-0002"); assert.equal(r2.data.no, "MR-2030-0002", "the printed number follows");
  assert.equal((await failure(DB.restoreRecord("zzz"))).code, "gone");
});

test("trash purge: respects the retention period, removes photos, purgeOne removes a single record", async () => {
  const { L, DB } = await fresh();
  for (const id of ["old", "new", "one"]) { const r = rec({ id }); r.data.photos = ["p-" + id]; await DB.saveRecord(r, { photoPuts: [photo("p-" + id, id)] }); await DB.deleteRecord(id); }
  await DB.run(["trash"], "readwrite", async tx => { const o = await DB.rq(tx.objectStore("trash").get("old")); await DB.rq(tx.objectStore("trash").put({ ...o, deletedAt: "2000-01-01T00:00:00.000Z" })); });
  assert.equal(await DB.purgeTrash(30), 1);
  assert.deepEqual(ids((await DB.loadAll()).trash), ["new", "one"]);
  assert.equal((await DB.getPhotosFor("old")).length, 0, "photos of purged records are deleted");
  assert.equal(await DB.purgeOne("one"), true);
  assert.equal(await DB.purgeOne("one"), false);
  assert.equal((await DB.getPhotosFor("one")).length, 0);
  assert.equal(await DB.purgeTrash(null), 1);
  assert.equal((await DB.loadAll()).trash.length, 0);
  assert.equal(L.get("TRASH_DAYS"), 30);
});

test("importBatch: adds new, updates newer, skips older/equal, never overwrites a different document's number", async () => {
  const { DB } = await fresh();
  const base = { id: "a", form: "MR", no: "MR-2030-0001", date: "2030-01-01", data: { project: "P" }, created: "2030-01-01T00:00:00.000Z", updated: "2030-01-01T00:00:00.000Z" };
  let r = await DB.importBatch({ records: [base] });
  assert.deepEqual([r.added, r.updated, r.skipped], [1, 0, 0]);
  r = await DB.importBatch({ records: [base] });
  assert.deepEqual([r.added, r.updated, r.skipped], [0, 0, 1], "idempotent: importing the same backup twice changes nothing");
  r = await DB.importBatch({ records: [{ ...base, updated: "2030-02-01T00:00:00.000Z", data: { project: "P2" } }] });
  assert.deepEqual([r.added, r.updated, r.skipped], [0, 1, 0]);
  assert.equal((await DB.getRecord("a")).project, "P2");
  r = await DB.importBatch({ records: [{ ...base, updated: "1999-01-01T00:00:00.000Z", data: { project: "OLD" } }] });
  assert.equal(r.skipped, 1);
  assert.equal((await DB.getRecord("a")).project, "P2", "older copy never wins");
  r = await DB.importBatch({ records: [{ ...base, id: "b", updated: "2030-03-01T00:00:00.000Z" }] });
  assert.equal(r.added, 0);
  assert.deepEqual(plain(r.conflicts), [{ id: "b", no: "MR-2030-0001", form: "MR" }]);
  assert.equal((await DB.loadAll()).records.length, 1);
});

test("importBatch: photos are stored only for documents that were actually written; trash is restored", async () => {
  const { DB } = await fresh();
  const mk = (id, no) => ({ id, form: "MR", no, date: "2030-01-01", data: { project: "P", photos: ["p-" + id] }, created: "2030-01-01T00:00:00.000Z", updated: "2030-01-01T00:00:00.000Z" });
  await DB.importBatch({ records: [mk("a", "MR-2030-0001")] });
  const res = await DB.importBatch({
    records: [mk("a", "MR-2030-0001"), mk("b", "MR-2030-0001"), mk("c", "MR-2030-0003")],
    trash: [{ ...mk("t", "MR-2030-0009"), deletedAt: "2030-01-02T00:00:00.000Z" }],
    photos: [photo("p-a", "a"), photo("p-b", "b"), photo("p-c", "c"), photo("p-t", "t"), photo("p-ghost", "ghost")]
  });
  assert.equal(res.added, 1); assert.equal(res.skipped, 1); assert.equal(res.conflicts.length, 1); assert.equal(res.trashed, 1);
  assert.equal(res.photos, 3, "c (new), t (trashed) and a (unchanged, but its photo was missing from the database) — never the conflicting b or the unknown owner");
  assert.equal(res.healed, 1, "exactly one photo was healed");
  const v = await DB.verify();
  assert.deepEqual(plain(v.orphanPhotos), []);
});

test("verify() finds orphan photos and dangling references; repair() fixes them", async () => {
  const { DB } = await fresh();
  const a = rec({ id: "a" }); a.data.photos = ["p1", "missing"];
  await DB.saveRecord(a, { photoPuts: [photo("p1", "a")] });
  await DB.run(["photos"], "readwrite", tx => DB.rq(tx.objectStore("photos").put(photo("orphan", "nobody"))));
  const v = plain(await DB.verify());
  assert.equal(v.ok, false);
  assert.deepEqual(v.orphanPhotos, ["orphan"]);
  assert.deepEqual(v.missingPhotos, [{ recId: "a", photoId: "missing" }]);
  assert.equal(v.records, 1);
  const fixed = plain(await DB.repair(v));
  assert.deepEqual(fixed, { removed: 1, fixed: 1 });
  const v2 = plain(await DB.verify());
  assert.equal(v2.ok, true);
  assert.deepEqual((await DB.getRecord("a")).data.photos, ["p1"]);
});

test("verify() accepts photos that belong to trashed documents and flags malformed records", async () => {
  const { DB } = await fresh();
  const a = rec({ id: "a" }); a.data.photos = ["p1"];
  await DB.saveRecord(a, { photoPuts: [photo("p1", "a")] });
  await DB.deleteRecord("a");
  assert.equal((await DB.verify()).ok, true);
  await DB.run(["records"], "readwrite", tx => DB.rq(tx.objectStore("records").put({ id: "bad", form: "NOPE", data: {} })));
  const v = plain(await DB.verify());
  assert.deepEqual(v.invalid, ["bad"]); assert.equal(v.ok, false);
});

test("audit log records create/update/delete/restore, newest first", async () => {
  const { DB } = await fresh();
  const a = await DB.saveRecord(rec({ id: "a" }));
  await DB.saveRecord({ ...a }, { expectRev: 1 });
  await DB.deleteRecord("a"); await DB.restoreRecord("a");
  const log = plain(await DB.auditLog());
  assert.deepEqual(log.map(e => e.action), ["restore", "delete", "update", "create"]);
  assert.equal(log[0].form, "MR");
  assert.equal((await DB.auditLog(2)).length, 2);
});

test("audit log is capped (oldest entries are trimmed)", async () => {
  const { L, DB } = await fresh();
  const cap = L.get("AUDIT_CAP");
  await DB.run(["audit"], "readwrite", async tx => { for (let i = 0; i < cap + 25; i++) tx.objectStore("audit").add({ ts: "2030-01-01T00:00:00.000Z", action: "x" + i }); });
  assert.equal(await DB.trimAudit(), 25);
  assert.equal(await DB.trimAudit(), 0);
  const log = await DB.auditLog(cap + 100);
  assert.equal(log.length, cap);
  assert.equal(log.at(-1).action, "x25", "the 25 oldest were dropped");
});

test("meta key/value store with fallback", async () => {
  const { DB } = await fresh();
  assert.equal(await DB.meta("lastBackup", "never"), "never");
  await DB.setMeta("lastBackup", "2030-01-01");
  assert.equal(await DB.meta("lastBackup", "never"), "2030-01-01");
});

test("wipe erases records, photos, trash, meta and audit", async () => {
  const { DB } = await fresh();
  const a = rec({ id: "a" }); a.data.photos = ["p1"];
  await DB.saveRecord(a, { photoPuts: [photo("p1", "a")] }); await DB.saveRecord(rec({ id: "b" })); await DB.deleteRecord("b"); await DB.setMeta("k", 1);
  await DB.wipe();
  const all = await DB.exportAll();
  assert.deepEqual([all.records.length, all.trash.length, all.photos.length], [0, 0, 0]);
  assert.equal(await DB.meta("k", "gone"), "gone");
  assert.equal((await DB.auditLog()).length, 0);
});

test("data survives closing and re-opening the database", async () => {
  const { DB } = await fresh();
  await DB.saveRecord(rec({ id: "a" }));
  DB.close();
  assert.deepEqual(ids((await DB.loadAll()).records), ["a"]);
});

test("write hook fires after commit with the stores touched; reads do not; a failing hook cannot break a commit", async () => {
  const { DB } = await fresh();
  const calls = [];
  DB.hooks.onWrite = s => calls.push([...s].sort().join("+"));
  await DB.saveRecord(rec({ id: "a" }));
  await DB.loadAll();
  assert.deepEqual(calls, ["audit+photos+records"]);
  DB.hooks.onWrite = () => { throw new Error("listener bug"); };
  await DB.saveRecord(rec({ id: "b" }));
  assert.equal((await DB.loadAll()).records.length, 2);
});

test("bulk: 300 documents saved, listed and verified", async () => {
  const { DB } = await fresh();
  for (let i = 1; i <= 300; i++) await DB.saveRecord(rec({ id: "bulk" + i, no: `MR-2031-${String(i).padStart(4, "0")}` }));
  assert.equal((await DB.loadAll()).records.length, 300);
  const v = await DB.verify();
  assert.equal(v.ok, true); assert.equal(v.records, 300);
});

test("exportAll returns every store needed for a backup", async () => {
  const { DB } = await fresh();
  const a = rec({ id: "a" }); a.data.photos = ["p1"];
  await DB.saveRecord(a, { photoPuts: [photo("p1", "a")] }); await DB.saveRecord(rec({ id: "b" })); await DB.deleteRecord("b");
  const all = await DB.exportAll();
  assert.deepEqual([all.records.length, all.trash.length, all.photos.length], [1, 1, 1]);
});

test("sanitizeRecord: accepts good records and rejects hostile or malformed ones", async () => {
  const { L } = await fresh(), s = x => { const r = L.get("sanitizeRecord")(x); return r && plain(r); };
  const ok = s({ id: "abc-1_x", form: "MR", data: { no: "MR-1", date: "2030-01-01", project: "P" } });
  assert.equal(ok.no, "MR-1", "number is taken from the data when the record lacks it");
  assert.equal(ok.date, "2030-01-01"); assert.equal(ok.rev, 0);
  assert.equal(s(null), null);
  assert.equal(s({ id: "../etc", form: "MR", data: {} }), null, "path-like ids are rejected");
  assert.equal(s({ id: "a".repeat(65), form: "MR", data: {} }), null);
  assert.equal(s({ id: "a", form: "XXX", data: {} }), null, "unknown form");
  assert.equal(s({ id: "a", form: "MR", data: [] }), null);
  assert.equal(s({ id: "a", form: "MR" }), null);
  assert.equal(s({ id: 5, form: "MR", data: {} }), null);
  assert.equal(s({ id: "a", form: "MR", data: {}, rev: 3 }).rev, 3);
  assert.equal(s({ id: "a", form: "MR", data: {}, rev: 3.5 }).rev, 0);
});

test("inline photos (legacy backups) are converted to blobs and back without loss", async () => {
  const { L, DB } = await fresh();
  const url = "data:image/png;base64,iVBORw0KGgo=";
  const { record, photos } = await L.get("deflateRecord")({ id: "a", form: "MR", no: "MR-1", data: { project: "P", photos: [url, "existing-id"] } });
  assert.equal(photos.length, 1);
  assert.equal(photos[0].mime, "image/png"); assert.equal(photos[0].w, 640); assert.equal(photos[0].size, 8);
  assert.deepEqual(plain(record.data.photos), [photos[0].id, "existing-id"]);
  await DB.saveRecord({ ...record, no: "MR-1" }, { photoPuts: photos });
  const back = await L.get("inflateRecord")(await DB.getRecord("a"));
  assert.equal(back.data.photos[0], url, "byte-identical round trip");
  const plainRec = { id: "b", form: "MR", data: { photos: ["x"] } };
  assert.equal((await L.get("deflateRecord")(plainRec)).photos.length, 0);
  assert.equal(L.get("isDataUrl")(url), true); assert.equal(L.get("isDataUrl")("p123"), false);
});

test("dataUrlToBlob handles base64, percent-encoded and malformed input", async () => {
  const { L } = await fresh(), f = L.get("dataUrlToBlob");
  assert.equal(await f("data:text/plain;base64,aGk=").text(), "hi");
  assert.equal(await f("data:text/plain,a%20b").text(), "a b");
  assert.throws(() => f("not a data url"), /bad data URL/);
});

test("sanitizeRecord: built-in object names are not forms (regression: form \"toString\" made every list fail to render)", async () => {
  const { L, DB } = await fresh(), s = x => L.get("sanitizeRecord")(x);
  for (const form of ["toString", "constructor", "__proto__", "hasOwnProperty", "valueOf", "prototype", "", null, 5, {}, []]) assert.equal(s({ id: "a", form, data: {} }), null, String(form));
  assert.ok(s({ id: "a", form: "SVR", data: {} }), "real forms still pass");
  assert.equal(L.get("isForm")("PO"), true); assert.equal(L.get("isForm")("toString"), false);
});

test("sanitizeRecord: a timestamp must be a real, non-future ISO date — \"9999\" can no longer win every 'newer' comparison", async () => {
  const { L } = await fresh(), s = x => plain(L.get("sanitizeRecord")({ id: "a", form: "MR", data: {}, ...x }));
  const now = new Date().toISOString();
  assert.equal(s({ updated: "2024-05-06T07:08:09.000Z" }).updated, "2024-05-06T07:08:09.000Z", "a good date is kept");
  assert.equal(s({ updated: "2024-05-06" }).updated, "2024-05-06");
  for (const bad of ["9999", "9999-12-31T00:00:00Z", "tomorrow", "2024-13-45T00:00:00Z", "", 5, null, {}]) {
    const u = s({ updated: bad }).updated;
    assert.ok(u >= now.slice(0, 16), `${JSON.stringify(bad)} → replaced by the current time (${u})`);
  }
  assert.equal(s({ updated: "2024-01-01T00:00:00.000Z", created: "9999" }).created, "2024-01-01T00:00:00.000Z", "created falls back to updated");
});

test("importBatch: a photo id that belongs to another document is never overwritten (a crafted backup cannot replace someone else's photo)", async () => {
  const { DB } = await fresh();
  const A = rec({ id: "A", no: "MR-2030-0101" }); A.data.photos = ["p1"];
  await DB.saveRecord(A, { photoPuts: [photo("p1", "A", "ORIGINAL")] });
  const mine = { id: "B", form: "MR", no: "MR-2030-0102", date: "2030-01-01", data: { project: "P" }, updated: "2030-01-01T00:00:00.000Z" };
  const r = await DB.importBatch({ records: [mine], photos: [photo("p1", "B", "HIJACK"), photo("p2", "B", "fine")] });
  assert.equal(r.photos, 1, "only the harmless photo was stored");
  assert.equal(r.photosSkipped, 1);
  const got = await DB.getPhotos(["p1"]);
  assert.equal(got.length, 1); assert.equal(got[0].recId, "A"); assert.equal(await got[0].blob.text(), "ORIGINAL");
  const again = await DB.importBatch({ records: [{ ...mine, updated: "2030-02-01T00:00:00.000Z" }], photos: [photo("p2", "B", "fine2")] });
  assert.equal(again.photos, 1, "restoring a document's OWN photo again still works (restores stay repeatable)");
});

test("importBatch heals photos the database has lost — without overwriting any photo that is still there", async () => {
  const { DB } = await fresh();
  const A = rec({ id: "A", no: "MR-2030-0201" }); A.data.photos = ["a1", "a2"];
  await DB.saveRecord(A, { photoPuts: [photo("a1", "A", "one"), photo("a2", "A", "two")] });
  const saved = await DB.getRecord("A");
  // the database loses a1 (disk problem, an earlier repair, a failed write…)
  await DB.saveRecord({ ...saved }, { expectRev: saved.rev, photoDels: ["a1"] });
  const stored = await DB.getRecord("A");
  const r = await DB.importBatch({ records: [{ ...stored, updated: "2000-01-01T00:00:00.000Z" }], photos: [photo("a1", "A", "ONE-FROM-BACKUP"), photo("a2", "A", "TWO-FROM-BACKUP"), photo("zz", "A", "not referenced")] });
  assert.equal(r.skipped, 1, "the document itself is unchanged");
  assert.equal(r.healed, 1, "only the missing, referenced photo came back");
  const got = await DB.getPhotos(["a1", "a2", "zz"]);
  assert.deepEqual(plain(got.map(p => p.id)).sort(), ["a1", "a2"]);
  assert.equal(await got.find(p => p.id === "a1").blob.text(), "ONE-FROM-BACKUP");
  assert.equal(await got.find(p => p.id === "a2").blob.text(), "two", "an existing photo is never overwritten");
  assert.equal((await DB.verify()).missingPhotos.length, 0, "the database is whole again");
});
