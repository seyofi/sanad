/* ============================================================================
 * Database layer — IndexedDB (browser-native transactional database)
 *
 *  records   {id, form, no, noKey, date, project, data, created, updated, rev}
 *            indexes: form, date, updated, project, noKey (UNIQUE, sparse)
 *  photos    {id, recId, mime, w, h, size, blob}      index: recId
 *  trash     deleted records kept 30 days (restorable)
 *  meta      key/value (schema, migration flags, last backup…)
 *  audit     append-only activity log (capped)
 *
 * Guarantees
 *  • every write is ONE atomic transaction (record + photos + audit together)
 *  • durability "strict" where the browser supports it; success is reported
 *    only after the transaction's `complete` event (never after the request)
 *  • unique document numbers enforced by the database, not only by the UI
 *  • optimistic concurrency (`rev`) detects edits made in another tab
 *  • verify()/repair() audit integrity: orphan photos, dangling references
 * ========================================================================== */
const DB_NAME = "sanad_db", DB_VERSION = 1, TRASH_DAYS = 30, AUDIT_CAP = 3000;

class DbError extends Error {
  constructor(code, detail) { super(code); this.name = "DbError"; this.code = code; this.detail = detail || null; }
}

const DB = (() => {
  let db = null, opening = null;
  /** `onWrite(stores)` fires after every committed write transaction (used to tell other tabs). */
  const hooks = { onWrite: null };

  const rq = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

  function upgrade(d, oldV) {
    if (oldV < 1) {
      const r = d.createObjectStore("records", { keyPath: "id" });
      r.createIndex("form", "form"); r.createIndex("date", "date"); r.createIndex("updated", "updated");
      r.createIndex("project", "project"); r.createIndex("noKey", "noKey", { unique: true });
      d.createObjectStore("photos", { keyPath: "id" }).createIndex("recId", "recId");
      d.createObjectStore("trash", { keyPath: "id" });
      d.createObjectStore("meta", { keyPath: "key" });
      d.createObjectStore("audit", { keyPath: "seq", autoIncrement: true }).createIndex("ts", "ts");
    }
  }

  function open() {
    if (db) return Promise.resolve(db);
    if (opening) return opening;
    opening = new Promise((res, rej) => {
      if (typeof indexedDB === "undefined") return rej(new DbError("unavailable"));
      let q;
      try { q = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { return rej(new DbError("unavailable", e)); }
      q.onupgradeneeded = e => upgrade(q.result, e.oldVersion);
      q.onsuccess = () => {
        db = q.result;
        db.onversionchange = () => { db.close(); db = null; opening = null; };
        db.onclose = () => { db = null; opening = null; };
        res(db);
      };
      q.onerror = () => rej(new DbError("open-failed", q.error));
      q.onblocked = () => rej(new DbError("blocked"));
    }).catch(e => { opening = null; throw e; });
    return opening;
  }

  /** Run `fn(tx)` inside one transaction; resolves with fn's result AFTER commit. */
  function run(stores, mode, fn) {
    return open().then(d => new Promise((res, rej) => {
      let tx, out;
      try { tx = mode === "readwrite" ? d.transaction(stores, mode, { durability: "strict" }) : d.transaction(stores, mode); }
      catch (e) { return rej(e); }
      tx.oncomplete = () => { res(out); if (mode === "readwrite" && hooks.onWrite) { try { hooks.onWrite(stores); } catch (_) { /* a listener must never break a commit */ } } };
      tx.onabort = () => rej(tx.error || new DbError("aborted"));
      Promise.resolve().then(() => fn(tx)).then(v => { out = v; }, e => { rej(e); try { tx.abort(); } catch (_) { /* already finished */ } });
    }));
  }

  const audit = (tx, action, rec, extra) => tx.objectStore("audit").add({ ts: nowISO(), action, form: rec && rec.form || "", no: rec && rec.no || "", recId: rec && rec.id || "", ...(extra || {}) });
  const mapErr = e => (e && e.name === "ConstraintError") ? new DbError("duplicate", e) : e;

  return {
    available: true,
    hooks, open, run, rq,

    /** Load every live record (lightweight: photos are separate) plus the trash. */
    async loadAll() {
      return run(["records", "trash"], "readonly", async tx => ({
        records: await rq(tx.objectStore("records").getAll()),
        trash: await rq(tx.objectStore("trash").getAll())
      }));
    },

    async getRecord(id) { return run(["records"], "readonly", tx => rq(tx.objectStore("records").get(id))); },

    /**
     * Save a record atomically with its photo changes.
     * @param rec         full record (id, form, no, date, data…)
     * @param opts.photoPuts   [{id, recId, mime, w, h, size, blob}]
     * @param opts.photoDels   [photoId]
     * @param opts.expectRev   revision the editor loaded (null for brand-new documents)
     * @throws DbError("duplicate" | "conflict" | "gone")
     */
    async saveRecord(rec, opts = {}) {
      const { photoPuts = [], photoDels = [], expectRev = null } = opts;
      try {
        return await run(["records", "photos", "audit"], "readwrite", async tx => {
          const rs = tx.objectStore("records"), old = await rq(rs.get(rec.id));
          if (expectRev != null) {
            if (!old) throw new DbError("gone");
            if (old.rev !== expectRev) throw new DbError("conflict", { current: old });
          } else if (old) {
            throw new DbError("conflict", { current: old });
          }
          const noKey = rec.no ? rec.form + "|" + rec.no : undefined;
          if (noKey) {
            const hit = await rq(rs.index("noKey").get(noKey));
            if (hit && hit.id !== rec.id) throw new DbError("duplicate", { current: hit });
          }
          const now = nowISO();
          const out = { ...rec, noKey, project: String(rec.data && rec.data.project || ""), created: old ? old.created : (rec.created || now), updated: now, rev: (old ? old.rev : 0) + 1 };
          if (!noKey) delete out.noKey;
          await rq(rs.put(out));
          const ps = tx.objectStore("photos");
          for (const p of photoPuts) await rq(ps.put({ ...p, recId: rec.id }));
          for (const id of photoDels) await rq(ps.delete(id));
          audit(tx, old ? "update" : "create", out, { photos: photoPuts.length - photoDels.length });
          return out;
        });
      } catch (e) { throw mapErr(e); }
    },

    /** Soft delete: record moves to the trash (photos stay until the trash is purged). */
    async deleteRecord(id) {
      return run(["records", "trash", "audit"], "readwrite", async tx => {
        const rec = await rq(tx.objectStore("records").get(id)); if (!rec) return false;
        await rq(tx.objectStore("trash").put({ ...rec, deletedAt: nowISO() }));
        await rq(tx.objectStore("records").delete(id));
        audit(tx, "delete", rec); return true;
      });
    },

    /** Bring a record back from the trash. `newNo` renumbers it when its number was reused. */
    async restoreRecord(id, newNo) {
      try {
        return await run(["records", "trash", "audit"], "readwrite", async tx => {
          const rec = await rq(tx.objectStore("trash").get(id)); if (!rec) throw new DbError("gone");
          const out = { ...rec }; delete out.deletedAt;
          if (newNo) { out.no = newNo; out.data = { ...out.data, no: newNo }; }
          out.noKey = out.no ? out.form + "|" + out.no : undefined; if (!out.noKey) delete out.noKey;
          if (out.noKey) { const hit = await rq(tx.objectStore("records").index("noKey").get(out.noKey)); if (hit) throw new DbError("duplicate", { current: hit }); }
          out.rev = (rec.rev || 0) + 1; out.updated = nowISO();
          await rq(tx.objectStore("records").put(out));
          await rq(tx.objectStore("trash").delete(id));
          audit(tx, "restore", out); return out;
        });
      } catch (e) { throw mapErr(e); }
    },

    /** Permanently delete trashed records (and their photos). `olderThanDays` = null → everything. */
    async purgeTrash(olderThanDays = TRASH_DAYS) {
      const cut = olderThanDays == null ? null : new Date(Date.now() - olderThanDays * 864e5).toISOString();
      return run(["trash", "photos", "audit"], "readwrite", async tx => {
        const list = await rq(tx.objectStore("trash").getAll()); let n = 0;
        for (const r of list) {
          if (cut && r.deletedAt > cut) continue;
          const keys = await rq(tx.objectStore("photos").index("recId").getAllKeys(r.id));
          for (const k of keys) await rq(tx.objectStore("photos").delete(k));
          await rq(tx.objectStore("trash").delete(r.id)); n++;
        }
        if (n) audit(tx, "purge", null, { count: n });
        return n;
      });
    },

    /** Permanently delete ONE trashed record and its photos. */
    async purgeOne(id) {
      return run(["trash", "photos", "audit"], "readwrite", async tx => {
        const r = await rq(tx.objectStore("trash").get(id)); if (!r) return false;
        const keys = await rq(tx.objectStore("photos").index("recId").getAllKeys(id));
        for (const k of keys) await rq(tx.objectStore("photos").delete(k));
        await rq(tx.objectStore("trash").delete(id)); audit(tx, "purge", r); return true;
      });
    },

    async getPhotos(ids) {
      if (!ids || !ids.length) return [];
      return run(["photos"], "readonly", async tx => {
        const s = tx.objectStore("photos"), out = [];
        for (const id of ids) { const p = await rq(s.get(id)); if (p) out.push(p); }
        return out;
      });
    },
    async getPhotosFor(recId) { return run(["photos"], "readonly", tx => rq(tx.objectStore("photos").index("recId").getAll(recId))); },

    async meta(key, fallback) { const r = await run(["meta"], "readonly", tx => rq(tx.objectStore("meta").get(key))); return r ? r.value : fallback; },
    async setMeta(key, value) { return run(["meta"], "readwrite", tx => rq(tx.objectStore("meta").put({ key, value }))); },

    async auditLog(limit = 200) {
      return run(["audit"], "readonly", async tx => {
        const all = await rq(tx.objectStore("audit").getAll()); return all.slice(-limit).reverse();
      });
    },
    async trimAudit() {
      return run(["audit"], "readwrite", async tx => {
        const s = tx.objectStore("audit"), n = await rq(s.count());
        if (n <= AUDIT_CAP) return 0;
        const keys = await rq(s.getAllKeys()); const del = keys.slice(0, n - AUDIT_CAP);
        for (const k of del) await rq(s.delete(k)); return del.length;
      });
    },

    /**
     * Bulk upsert used by restore, folder-sync and the legacy migration.
     * A record is written when it is new or newer than the stored one.
     * Returns counts; number clashes with a different document are reported, not overwritten.
     */
    async importBatch({ records = [], trash = [], photos = [] }, label = "import") {
      return run(["records", "trash", "photos", "audit"], "readwrite", async tx => {
        const rs = tx.objectStore("records"), ts = tx.objectStore("trash"), ps = tx.objectStore("photos");
        const res = { added: 0, updated: 0, skipped: 0, trashed: 0, conflicts: [], photos: 0, healed: 0 };
        const owners = new Set();   // photos are stored only for documents that were actually written
        const heal = new Map();     // unchanged documents: photo ids they reference — restored from the backup only when the database has lost them
        for (const r0 of records) {
          const old = await rq(rs.get(r0.id));
          if (old && (r0.updated || "") <= (old.updated || "")) { res.skipped++; heal.set(old.id, new Set(Array.isArray(old.data && old.data.photos) ? old.data.photos : [])); continue; }
          const r = { ...r0 }; r.noKey = r.no ? r.form + "|" + r.no : undefined; if (!r.noKey) delete r.noKey;
          r.project = String(r.data && r.data.project || "");
          if (r.noKey) { const hit = await rq(rs.index("noKey").get(r.noKey)); if (hit && hit.id !== r.id) { res.conflicts.push({ id: r.id, no: r.no, form: r.form }); continue; } }
          r.rev = Math.max(old ? old.rev || 0 : 0, r.rev || 0) + 1;
          await rq(rs.put(r)); old ? res.updated++ : res.added++; owners.add(r.id);
          await rq(ts.delete(r.id));
        }
        for (const r of trash) { if (!(await rq(rs.get(r.id))) && !(await rq(ts.get(r.id)))) { await rq(ts.put(r)); owners.add(r.id); res.trashed++; } }
        for (const p of photos) {
          if (!owners.has(p.recId)) {
            if (heal.has(p.recId) && heal.get(p.recId).has(p.id) && !(await rq(ps.get(p.id)))) { await rq(ps.put(p)); res.photos++; res.healed++; }   // a backup can bring back a photo the database lost
            continue;
          }
          const had = await rq(ps.get(p.id));                       // a photo id that already belongs to ANOTHER document is never overwritten
          if (had && had.recId !== p.recId) { res.photosSkipped = (res.photosSkipped || 0) + 1; continue; }
          await rq(ps.put(p)); res.photos++;
        }
        audit(tx, label, null, { added: res.added, updated: res.updated, photos: res.photos });
        return res;
      });
    },

    /** Everything needed for a backup (blobs stay file-backed until read). */
    async exportAll() {
      return run(["records", "trash", "photos"], "readonly", async tx => ({
        records: await rq(tx.objectStore("records").getAll()),
        trash: await rq(tx.objectStore("trash").getAll()),
        photos: await rq(tx.objectStore("photos").getAll())
      }));
    },

    /** Integrity audit. Never modifies data. */
    async verify() {
      return run(["records", "trash", "photos"], "readonly", async tx => {
        const records = await rq(tx.objectStore("records").getAll()), trash = await rq(tx.objectStore("trash").getAll());
        const photos = await rq(tx.objectStore("photos").getAllKeys());
        const photoSet = new Set(photos), owners = new Set([...records, ...trash].map(r => r.id));
        const rep = { records: records.length, trash: trash.length, photos: photos.length, invalid: [], missingPhotos: [], orphanPhotos: [], numberClashes: [] };
        const seen = new Map();
        for (const r of records) {
          if (!r || typeof r.id !== "string" || !isForm(r.form) || !r.data || typeof r.data !== "object") { rep.invalid.push(r && r.id || "?"); continue; }
          if (r.no) { const k = r.form + "|" + r.no; if (seen.has(k)) rep.numberClashes.push(k); seen.set(k, r.id); }
          for (const pid of Array.isArray(r.data.photos) ? r.data.photos : []) if (!photoSet.has(pid)) rep.missingPhotos.push({ recId: r.id, photoId: pid });
        }
        const prs = await rq(tx.objectStore("photos").getAll());
        for (const p of prs) if (!owners.has(p.recId)) rep.orphanPhotos.push(p.id);
        rep.bytes = prs.reduce((a, p) => a + (p.size || 0), 0);
        rep.ok = !rep.invalid.length && !rep.missingPhotos.length && !rep.orphanPhotos.length && !rep.numberClashes.length;
        return rep;
      });
    },

    /** Fix what verify() found: drop orphan photos and dangling photo references. */
    async repair(rep) {
      return run(["records", "photos", "audit"], "readwrite", async tx => {
        let removed = 0, fixed = 0;
        for (const id of rep.orphanPhotos) { await rq(tx.objectStore("photos").delete(id)); removed++; }
        const byRec = new Map();
        for (const m of rep.missingPhotos) { (byRec.get(m.recId) || byRec.set(m.recId, new Set()).get(m.recId)).add(m.photoId); }
        for (const [recId, gone] of byRec) {
          const r = await rq(tx.objectStore("records").get(recId)); if (!r) continue;
          r.data = { ...r.data, photos: r.data.photos.filter(p => !gone.has(p)) }; r.rev = (r.rev || 0) + 1; r.updated = nowISO();
          await rq(tx.objectStore("records").put(r)); fixed++;
        }
        audit(tx, "repair", null, { removed, fixed });
        return { removed, fixed };
      });
    },

    /** Erase everything (used by "reset to factory"). */
    async wipe() {
      return run(["records", "photos", "trash", "meta", "audit"], "readwrite", async tx => {
        for (const n of ["records", "photos", "trash", "meta", "audit"]) await rq(tx.objectStore(n).clear());
      });
    },

    async estimate() {
      try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); return { usage: e.usage || 0, quota: e.quota || 0 }; } } catch (e) { /* ignore */ }
      return { usage: 0, quota: 0 };
    },
    async persist() {
      try { if (navigator.storage && navigator.storage.persist) { if (await navigator.storage.persisted()) return true; return await navigator.storage.persist(); } } catch (e) { /* ignore */ }
      return false;
    },
    close() { if (db) { db.close(); db = null; opening = null; } }
  };
})();

/* ---------- inline-photo conversion (legacy backups, folder mirror) ---------- */
const isDataUrl = s => typeof s === "string" && s.startsWith("data:");

function dataUrlToBlob(u) {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(u); if (!m) throw new Error("bad data URL");
  const mime = m[1] || "application/octet-stream", bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
  const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type: mime });
}
function blobToDataUrl(b) {
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(fr.error); fr.readAsDataURL(b); });
}
function imageSize(src) {
  return new Promise(r => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.onerror = () => r([0, 0]); i.src = src; });
}

/** Convert a record whose data.photos holds inline data-URLs into {record, photos[]}. */
async function deflateRecord(r) {
  const d = r.data || {}, list = Array.isArray(d.photos) ? d.photos : [];
  if (!list.some(isDataUrl)) return { record: r, photos: [] };
  const photos = [], ids = [], caps = {};
  for (const item of list) {
    if (isDataUrl(item)) {
      let blob; try { blob = dataUrlToBlob(item); } catch (e) { continue; }
      const url = URL.createObjectURL(blob); const [w, h] = await imageSize(url); URL.revokeObjectURL(url);
      const id = uid("p"); ids.push(id); photos.push({ id, recId: r.id, mime: blob.type, w, h, size: blob.size, blob });
    } else if (typeof item === "string") ids.push(item);
  }
  return { record: { ...r, data: { ...d, photos: ids } }, photos };
}
/** Opposite direction: photos as data-URLs so the JSON file is self-contained. */
async function inflateRecord(r) {
  const ids = Array.isArray(r.data && r.data.photos) ? r.data.photos : [];
  if (!ids.length) return r;
  const ps = await DB.getPhotos(ids), urls = [];
  for (const p of ps) urls.push(await blobToDataUrl(p.blob));
  return { ...r, data: { ...r.data, photos: urls } };
}

/** An ISO date-time that is not in the future — otherwise "" (a text like "9999" would win every "newer wins" comparison forever). */
const stamp = v => { if (typeof v !== "string" || !/^\d{4}-\d\d-\d\d(T[\d:.]+(Z|[+-]\d\d:?\d\d)?)?$/.test(v)) return ""; const t = Date.parse(v); return Number.isFinite(t) && t <= Date.now() + 864e5 ? v : ""; };

/** Validate/sanitise a record coming from outside (backup file, folder, legacy storage). */
function sanitizeRecord(r) {
  if (!r || typeof r !== "object") return null;
  if (typeof r.id !== "string" || !/^[\w-]{1,64}$/.test(r.id)) return null;
  if (!isForm(r.form)) return null;
  const data = r.data && typeof r.data === "object" && !Array.isArray(r.data) ? r.data : null; if (!data) return null;
  const s = v => (typeof v === "string" ? v : "");
  return { id: r.id, form: r.form, no: s(r.no) || s(data.no), date: s(r.date) || s(data.date), data, created: stamp(r.created) || stamp(r.updated) || nowISO(), updated: stamp(r.updated) || nowISO(), rev: Number.isInteger(r.rev) ? r.rev : 0 };
}
