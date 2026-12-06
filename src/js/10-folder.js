/* ============================================================================
 * Optional mirror to a folder on the computer (File System Access API —
 * Edge / Chrome on desktop). IndexedDB stays the source of truth; the folder
 * receives one self-contained JSON file per document (photos inline, same
 * format as earlier versions) plus every exported PDF / Word / Excel file.
 * ========================================================================== */
const DIR = { root: null, ok: false, ROOT_NAME: "سجلات النماذج" };
const fdName = id => `${FORMS[id].code} ${FORMS[id].ar}`;
const fileOf = r => safeName(r.no || r.id) + ".json";

function dirIdb() { return new Promise((res, rej) => { const q = indexedDB.open("fs_dir", 1); q.onupgradeneeded = () => q.result.createObjectStore("h"); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
async function dirHandleGet() { try { const db = await dirIdb(); return await new Promise(r => { const q = db.transaction("h").objectStore("h").get("root"); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); } catch (e) { return null; } }
async function dirHandleSet(v) { try { const db = await dirIdb(); db.transaction("h", "readwrite").objectStore("h").put(v, "root"); } catch (e) { /* ignore */ } }

function dirState() {
  const el = $("#dirState"); if (!el) return;
  if (!window.showDirectoryPicker) { el.textContent = t("dir.unsupported"); el.className = "warn"; $("#btnDir").hidden = true; return; }
  if (DIR.ok) { el.innerHTML = `<svg class="ic"><use href="#i-folder"/></svg> ${esc(t("dir.connected"))} <b>${esc(DIR.root.name)}</b>`; el.className = "ok"; $("#btnDirT").textContent = t("dir.change"); }
  else { el.textContent = DIR.root ? t("dir.needsPermission") : t("dir.none"); el.className = "warn"; $("#btnDirT").textContent = DIR.root ? t("dir.allow") : t("dir.choose"); }
}
async function useRoot(h) {
  DIR.root = h.name === DIR.ROOT_NAME ? h : await h.getDirectoryHandle(DIR.ROOT_NAME, { create: true });
  DIR.ok = true; await dirHandleSet(DIR.root); dirState(); await syncFolder();
}
async function connectDir() {
  try {
    if (DIR.root && !DIR.ok) { if (await DIR.root.requestPermission({ mode: "readwrite" }) === "granted") { DIR.ok = true; dirState(); await syncFolder(); return; } }
    const h = await window.showDirectoryPicker({ id: "forms", mode: "readwrite" }); await useRoot(h);
  } catch (e) { if (e.name !== "AbortError") uiAlert(t("dir.accessFail", { msg: e.message })); }
}
async function initDir() {
  if (!window.showDirectoryPicker) { dirState(); return; }
  const h = await dirHandleGet();
  if (h) { DIR.root = h; try { DIR.ok = (await h.queryPermission({ mode: "readwrite" })) === "granted"; } catch (e) { DIR.ok = false; } }
  dirState(); if (DIR.ok) await syncFolder();
}
async function formDir(id) { return DIR.root.getDirectoryHandle(fdName(id), { create: true }); }

async function writeRec(r) {
  if (!DIR.ok) return false;
  try {
    const full = await inflateRecord(r);
    const d = await formDir(r.form), name = fileOf(r);
    if (r.file && r.file !== name) { try { await d.removeEntry(r.file); } catch (e) { /* old name already gone */ } }
    const w = await (await d.getFileHandle(name, { create: true })).createWritable();
    await w.write(JSON.stringify({ app: "forms-system", code: FORMS[r.form].code, ...full, file: name }, null, 1)); await w.close();
    r.file = name; return true;
  } catch (e) { console.error(e); toast(t("dir.writeFail", { msg: e.message })); return null; }   // null = tried and failed (false = no folder connected)
}
async function removeRecFile(r) { if (!DIR.ok) return; try { await (await formDir(r.form)).removeEntry(r.file || fileOf(r)); } catch (e) { /* not there */ } }

/** Two-way merge: newer wins; then write whatever the folder is missing. */
async function syncFolder() {
  if (!DIR.ok) return;
  let read = 0, wrote = 0; const seen = new Set(), batch = { records: [], photos: [] };
  try {
    for (const id of ORDER) {
      const d = await formDir(id);
      for await (const [name, h] of d.entries()) {
        if (h.kind !== "file" || !name.endsWith(".json")) continue;
        try {
          const raw = JSON.parse(await (await h.getFile()).text()), clean = sanitizeRecord(raw); if (!clean) continue;
          seen.add(clean.id);
          if (trashed.some(x => x.id === clean.id)) { try { await d.removeEntry(name); } catch (e) { /* locked: it stays, but is never brought back */ } continue; }   // deleted here — a leftover file must not resurrect it
          const mine = records.find(x => x.id === clean.id);
          if (mine && (clean.updated || "") <= (mine.updated || "")) { mine.file = name; continue; }
          const { record, photos } = await deflateRecord(clean);
          record.file = name; batch.records.push(record); batch.photos.push(...photos); read++;
        } catch (e) { console.warn("corrupt file", name); }
      }
    }
    if (batch.records.length) { await DB.importBatch(batch, "folder-sync"); await reloadCache(); }
    for (const r of records) if (!seen.has(r.id)) { if (await writeRec(r)) wrote++; }
    if (read || wrote) toast(t("dir.synced", { read, wrote }));
  } catch (e) { uiAlert(t("dir.syncFail", { msg: e.message })); }
}
