/* ============================================================================
 * Application — state, dialogs, document lifecycle (open / validate / save),
 * dashboard, records, trash and the visits log.
 * ========================================================================== */
let records = [];      // in-memory cache of live records (lightweight — photos live in their own store)
let trashed = [];      // deleted records, restorable for 30 days
let cur = null;        // the open document: {form, id, rev, data, photos[], origPhotoIds[]}
let dirty = false;
let dbReady = false;

const formName = id => pick(FORMS[id].ar, FORMS[id].en.replace(/\s*\(.*\)/, ""));

/* ---------- tiny UI helpers ---------- */
function toast(msg, ms = 2400) {
  const el = $("#toast"); el.textContent = msg; el.classList.add("show");
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove("show"), ms);
}
function busy(msg) {
  const el = $("#busy"); if (msg === false) { el.classList.remove("on"); return; }
  $("#busyTxt").textContent = msg || t("busy.default"); el.classList.add("on");
}
let _dlgQueue = Promise.resolve();
/** Promise-based modal message (replaces alert/confirm so text follows the interface language). */
function uiDialog({ title = "", body = "", ok = t("btn.ok"), cancel = null, danger = false, esc = false }) {
  const run = () => new Promise(res => {
    const d = $("#dlgMsg"), okB = $("#msgOk"), cB = $("#msgCancel");
    $("#msgTitle").textContent = title || t("app.name"); $("#msgBody").textContent = body;
    okB.textContent = ok; okB.classList.toggle("danger", !!danger); cB.hidden = !cancel; if (cancel) cB.textContent = cancel;
    let done = false; const fin = v => { if (done) return; done = true; d.close(); res(v); };
    okB.onclick = () => fin(true); cB.onclick = () => fin(false); d.oncancel = e => { e.preventDefault(); fin(esc); };
    d.showModal(); (danger && cancel ? cB : okB).focus();
  });
  const p = _dlgQueue.then(run); _dlgQueue = p.catch(() => { }); return p;
}
const uiAlert = (body, o = {}) => uiDialog({ body, ...o });
const uiConfirm = (body, o = {}) => uiDialog({ body, cancel: t("btn.cancel"), ...o });

let editSeq = 0;       // bumped by every edit, so a save can tell whether the user typed while it was running
function setDirty(v) {
  dirty = v; if (v) editSeq++;
  const el = $("#state");
  el.textContent = v ? t("state.unsaved") : (cur && cur.id ? t("state.saved") : "");
  el.className = v ? "warn" : "ok";
  if (v) scheduleDraft();
}
/** True when it is safe to leave the open document (nothing unsaved, or the user agreed to discard). */
async function guard() {
  if (!dirty) return true;
  const ok = await uiConfirm(t("msg.unsaved"), { ok: t("msg.discard"), danger: true });
  if (ok) await clearDraft();
  return ok;
}

/* ---------- unsaved-draft safety net (survives a killed tab / battery death) ---------- */
const scheduleDraft = debounce(() => saveDraft(), 2500);
async function saveDraft() {
  if (!cur || !dirty || !dbReady) return;
  try {
    const fresh = cur.photos.filter(p => p.isNew).map(p => ({ id: p.id, mime: p.mime, w: p.w, h: p.h, size: p.size, blob: p.blob }));
    if (fresh.reduce((a, p) => a + p.size, 0) > 40e6) fresh.length = 0;
    await DB.setMeta("draft", { form: cur.form, id: cur.id, rev: cur.rev, data: cur.data, photos: fresh, ts: nowISO() });
  } catch (e) { /* a failed draft must never disturb typing */ }
}
async function clearDraft() { scheduleDraft.cancel(); if (!dbReady) return; try { await DB.setMeta("draft", null); } catch (e) { /* ignore */ } }
async function offerDraft() {
  let dr = null; try { dr = await DB.meta("draft", null); } catch (e) { return false; }
  if (!dr || !dr.data || !isForm(dr.form)) return false;
  const ok = await uiConfirm(t("draft.found", { form: formName(dr.form), no: dr.data.no || "—", time: fmtStamp(dr.ts) }), { ok: t("draft.restore"), cancel: t("draft.discard"), esc: null });
  if (ok === null) return false;                      // Esc is "decide later" — the saved draft is kept, never thrown away by accident
  if (!ok) { await clearDraft(); return false; }
  await openForm(dr.form, null, { draft: dr }); return true;
}

/* ---------- database cache ---------- */
async function reloadCache() { const all = await DB.loadAll(); records = all.records; trashed = all.trash; }
function cacheUpsert(rec) { const i = records.findIndex(r => r.id === rec.id); if (i >= 0) records[i] = rec; else records.push(rec); }

/* ---------- calculations (totals, VAT, words) ---------- */
function calc() {
  if (!cur) return;
  const der = computeDerived(cur.form, cur.data, settings);
  Object.assign(cur.data, der);
  $$("#pages .calc").forEach(el => { el.textContent = cur.data[el.dataset.k] || ""; });
  if (cur.form === "PAY") { const w = $('#pages [data-k="words"]'); if (w && document.activeElement !== w) w.textContent = cur.data.words || ""; }
}

/* ---------- opening a document ---------- */
async function openForm(id, rec, opts = {}) {
  if (!FORMS[id]) id = ORDER.find(formOn) || "MR";
  releasePhotos(); relayoutSoon.cancel(); sugClose();
  document.body.classList.remove("dashboard-mode"); $("#dashboard").hidden = true;
  const F = FORMS[id], dr = opts.draft;
  cur = { form: id, id: rec ? rec.id : (dr ? dr.id : null), rev: rec ? rec.rev : (dr ? dr.rev : null), data: rec ? deepClone(rec.data) : (dr ? deepClone(dr.data) : {}), photos: [], origPhotoIds: [] };
  if (rec) await loadPhotosInto(cur, cur.data.photos);
  else if (dr) {
    const known = (cur.data.photos || []).filter(pid => !(dr.photos || []).some(p => p.id === pid));
    await loadPhotosInto(cur, known);
    for (const p of dr.photos || []) cur.photos.push({ id: p.id, blob: p.blob, url: URL.createObjectURL(p.blob), w: p.w, h: p.h, mime: p.mime, size: p.size, isNew: true });
    cur.photos.sort((a, b) => (dr.data.photos || []).indexOf(a.id) - (dr.data.photos || []).indexOf(b.id));
    syncPhotoIds();
  } else {
    const d = cur.data;
    if (F.blocks.some(b => b.rows && b.rows.flat().some(f => f.auto))) d.no = nextNoFor(id, records);
    d.date = today(); d.project = settings.project || "";
    if (hasBlock(id, "photos")) d.photos = [];
    for (const f of formFields(id)) if (f.user && settings.user) d[f.k] = settings.user;
    if (id === "PO" || id === "PAY") d.currency = "sar";
    if (id === "PAY") d.iban = "SA";
  }
  $("#zw").dataset.form = id;
  $$(".nav button[data-form]").forEach(b => b.classList.toggle("act", b.dataset.form === id));
  updateImportBtn();
  $("#photoTools").hidden = !hasBlock(id, "photos");
  await layoutForm(true); calc(); setDirty(!!dr); updateTitle(); fit();
  if (!opts.noFocus) focusFirstInput();
}
/** "Import from <earlier document>" button of the open form (MR → PO → GRN / PAY). */
function updateImportBtn() {
  const b = $("#btnImport"), F = cur && FORMS[cur.form];
  b.hidden = !(F && F.from);
  if (F && F.from) b.textContent = "⤵ " + t("title.importFrom", { form: formName(F.from[0]) });
}
function updateTitle() { if (!cur) return; $("#title").textContent = formName(cur.form) + (cur.data.no ? " — " + cur.data.no : ""); updatePageInfo(); }
function updatePageInfo() {
  const el = $("#pageInfo"); if (!el) return;
  el.textContent = cur && FORMS[cur.form].paginate ? t("title.pages", { n: LAYOUT.pages }) : ""; el.hidden = !(cur && FORMS[cur.form].paginate);
}

/* ---------- navigation between fields ---------- */
const editables = () => $$('#pages [contenteditable]:not([contenteditable="false"])').filter(el => !el.closest(".calc"));
function focusRelative(el, step) { const all = editables(), i = all.indexOf(el), next = all[i + step]; if (next) { next.focus(); next.scrollIntoView({ block: "nearest", inline: "nearest" }); } }
function focusFirstInput() { requestAnimationFrame(() => { if (matchMedia("(pointer:coarse)").matches) return; const first = editables()[0]; if (first) first.focus({ preventScroll: true }); }); }

/* ---------- validation ---------- */
function requiredItems(prefix, fields) {
  const b = FORMS[cur.form].blocks.find(x => x.t === "table" && x.k === prefix), rows = b ? b.n : 0;
  return b && Array.from({ length: rows }, (_, i) => fields.every(k => String(cur.data[`${prefix}.${i}.${k}`] || "").trim())).some(Boolean);
}
function validateCurrent() {
  $$("#pages .input-invalid").forEach(el => el.classList.remove("input-invalid"));
  const F = FORMS[cur.form], d = cur.data, missing = [];
  for (const k of F.required || []) if (!String(d[k] ?? "").trim()) missing.push({ k, label: fieldLabel(cur.form, k, LANG) });
  if (F.itemRule && !requiredItems("items", F.itemRule)) missing.push({ k: "items.0." + F.itemRule[0], label: t("val.oneItem") });
  if (cur.form === "PAY" && d.iban && String(d.iban).trim() !== "SA") {
    if (!/^SA\d{22}$/.test(normalizeIban(d.iban))) missing.push({ k: "iban", label: t("val.iban") });
    else if (!ibanChecksumOk(normalizeIban(d.iban))) missing.push({ k: "iban", label: t("val.ibanCheck") });
  }
  if (missing.length) {
    const first = missing[0], target = $(`#pages [data-k="${CSS.escape(first.k)}"]`) || $(`#pages [data-k^="${CSS.escape(first.k.split(".")[0])}"]`);
    if (target) { target.classList.add("input-invalid"); target.focus(); target.scrollIntoView({ block: "center", inline: "nearest" }); }
    toast(t("val.fill", { label: first.label }) + (missing.length > 1 ? ` (+${missing.length - 1})` : ""), 3200);
    return false;
  }
  return true;
}

/* ---------- saving ---------- */
/** One save at a time: a second Ctrl+S / double click joins the one already running instead of racing it. */
let saving = null;
function save() { if (!saving) saving = doSave().finally(() => { saving = null; }); return saving; }

/** The open document lost its stored record (deleted here or in another window): saving creates a NEW record, so its photos must be stored again under new ids — the old ones belong to the trashed record and vanish with it. */
function becomeNewDocument() {
  cur.id = null; cur.rev = null; cur.origPhotoIds = [];
  for (const p of cur.photos) { p.id = uid("p"); p.isNew = true; }
  syncPhotoIds();
}

async function doSave() {
  if (!cur) return false;
  if (!dbReady) { uiAlert(t("db.unavailable")); return false; }
  await settleLayout();
  for (const k of Object.keys(cur.data)) if (typeof cur.data[k] === "string") cur.data[k] = cur.data[k].replace(/\s+$/, "");   // a trailing newline typed in a multi-line field is not content
  if (!validateCurrent()) return false;
  const d = cur.data, seq = editSeq;                       // anything typed after this point is NOT part of this save
  const rec = { id: cur.id || uid("r"), form: cur.form, no: d.no || "", date: d.date || "", data: d };
  if (cur.id) { const old = records.find(r => r.id === cur.id); if (old) rec.created = old.created; }
  const puts = cur.photos.filter(p => p.isNew).map(p => ({ id: p.id, mime: p.mime, w: p.w, h: p.h, size: p.size, blob: p.blob }));
  const dels = cur.origPhotoIds.filter(id => !cur.photos.some(p => p.id === id));
  let saved;
  try { saved = await DB.saveRecord(rec, { photoPuts: puts, photoDels: dels, expectRev: cur.id ? cur.rev : null }); }
  catch (e) { return handleSaveError(e); }
  const putIds = new Set(puts.map(p => p.id));
  cur.id = saved.id; cur.rev = saved.rev;
  cur.photos.forEach(p => { if (putIds.has(p.id)) p.isNew = false; });                                   // only the photos that were really written
  cur.origPhotoIds = [...cur.origPhotoIds.filter(id => !dels.includes(id)), ...putIds];
  cacheUpsert({ ...saved, data: deepClone(saved.data) }); DB.persist();                                    // the cache never shares the object being edited
  if (editSeq === seq) clearDraft();
  const inFolder = await writeRec(saved);
  if (editSeq === seq) setDirty(false);                                                                    // edits made during the save stay "unsaved"
  updateTitle();
  if (inFolder && settings.out.auto.length && settings.out.desk === "folder") { exportAs(settings.out.auto, true); return true; }
  if (inFolder !== null) toast(inFolder ? t("save.okFolder", { where: `${fdName(saved.form)} / ${saved.file}` }) : (DIR.root ? t("save.okBrowserOnly") : t("save.ok")));   // null = the folder write failed: its own message stays on screen
  return true;
}
async function handleSaveError(e) {
  if (e && e.code === "duplicate") {
    const k = $('#pages [data-k="no"]'); if (k) { k.classList.add("input-invalid"); k.focus(); }
    await uiAlert(t("save.duplicate", { no: cur.data.no, next: nextNoFor(cur.form, records) })); return false;
  }
  if (e && e.code === "conflict") {
    const cur2 = e.detail && e.detail.current;
    const ok = await uiConfirm(t("save.conflict"), { ok: t("save.overwrite"), danger: true });
    if (ok && cur2) { cur.rev = cur2.rev; return doSave(); }
    return false;
  }
  if (e && e.code === "gone") { becomeNewDocument(); await uiAlert(t("save.gone")); return doSave(); }
  if (e && e.name === "QuotaExceededError") { await uiAlert(t("save.quota")); return false; }
  console.error(e); await uiAlert(t("save.fail", { msg: (e && (e.message || e.name)) || String(e) })); return false;
}

/* ---------- dashboard ---------- */
const dashMoney = v => { const n = num(v); return n ? n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00"; };
const brandMark = cls => `<svg class="mark ${cls || ""}" aria-hidden="true"><use href="#mark"/></svg>`;

async function showDashboard() {
  if (!(await guard())) return;
  releasePhotos(); sugClose(); relayoutSoon.cancel(); cur = null;
  document.body.classList.add("dashboard-mode");
  const box = $("#dashboard"); box.hidden = false;
  const enabled = ORDER.filter(formOn), total = records.length, year = String(new Date().getFullYear());
  const yearCount = records.filter(r => String(r.date || "").startsWith(year)).length;
  const poTotal = round2(records.filter(r => r.form === "PO").reduce((a, r) => a + num(r.data.grand), 0));
  const payTotal = round2(records.filter(r => r.form === "PAY").reduce((a, r) => a + num(r.data.total), 0));
  const visits = records.filter(r => r.form === "SVR").length;
  const recent = [...records].sort((a, b) => (b.updated || "").localeCompare(a.updated || "")).slice(0, 8);
  const typeCards = enabled.map(id => `<button class="dash-type" data-form="${id}"><span><b>${esc(formName(id))}</b><small>${esc(FORMS[id].code)}</small></span><strong>${records.filter(r => r.form === id).length}</strong></button>`).join("");
  const rows = recent.length ? recent.map(r => `<tr data-rec="${esc(r.id)}" tabindex="0"><td>${esc(formName(r.form))}</td><td class="serial">${esc(r.no || "—")}</td><td class="ltr">${esc(r.date || "—")}</td><td>${esc(partyOf(r.data) || "—")}</td><td>${esc(r.data.project || "—")}</td></tr>`).join("") : `<tr><td colspan="5" class="dash-empty">${esc(t("dash.empty"))}</td></tr>`;
  const logo = logoSrc();
  box.innerHTML = `<div class="dash-hero">${logo ? `<img class="dash-hero-logo" src="${esc(logo)}" alt="">` : brandMark("dash-mark")}<div><h1>${esc(t("dash.title"))}</h1><p>${esc(settings.company || t("dash.subtitle"))}</p></div><div class="dash-date"><b class="ltr">${esc(today())}</b><small>${esc(t("dash.today"))}</small></div></div>
  <div class="dash-cards"><div class="dash-card blue"><span class="label">${esc(t("dash.total"))}</span><strong class="value">${total}</strong><span class="sub">${esc(t("dash.totalSub"))}</span></div>
  <div class="dash-card accent"><span class="label">${esc(t("dash.thisYear"))}</span><strong class="value">${yearCount}</strong><span class="sub">${esc(t("dash.sinceYear", { y: year }))}</span></div>
  <div class="dash-card gold"><span class="label">${esc(t("dash.poTotal"))}</span><strong class="value">${dashMoney(poTotal)}</strong><span class="sub">${esc(t("dash.sar"))}</span></div>
  <div class="dash-card purple"><span class="label">${esc(t("dash.payTotal"))}</span><strong class="value">${dashMoney(payTotal)}</strong><span class="sub">${esc(t("dash.sar"))}</span></div></div>
  <div class="dash-grid"><section class="dash-panel"><h2>${esc(t("dash.forms"))} <small>${esc(t("dash.formsHint"))}</small></h2><div class="dash-types">${typeCards}</div><div class="dash-footer"><span>${esc(t("dash.enabled", { n: enabled.length }))}</span><button class="dash-link" data-action="records">${esc(t("dash.allRecords"))}</button></div></section>
  <section class="dash-panel"><h2>${esc(t("dash.quick"))}</h2><div class="dash-actions">
   <button class="dash-action" data-action="new"><b>＋ ${esc(t("dash.newDoc"))}</b><small>${esc(t("dash.newDocSub"))}</small></button>
   <button class="dash-action" data-action="visits"><b><svg class="ic"><use href="#i-pin"/></svg> ${esc(t("dash.visits"))} (${visits})</b><small>${esc(t("dash.visitsSub"))}</small></button>
   <button class="dash-action" data-action="records"><b><svg class="ic"><use href="#i-list"/></svg> ${esc(t("dash.records"))}</b><small>${esc(t("dash.recordsSub"))}</small></button>
   <button class="dash-action" data-action="backup"><b><svg class="ic"><use href="#i-download"/></svg> ${esc(t("dash.backup"))}</b><small>${esc(t("dash.backupSub"))}</small></button>
   <button class="dash-action" data-action="db"><b><svg class="ic"><use href="#i-db"/></svg> ${esc(t("dash.db"))}</b><small>${esc(t("dash.dbSub"))}</small></button>
   <button class="dash-action" data-action="settings"><b><svg class="ic"><use href="#i-sliders"/></svg> ${esc(t("dash.settings"))}</b><small>${esc(t("dash.settingsSub"))}</small></button></div></section></div>
  <section class="dash-panel" style="margin-top:18px"><h2>${esc(t("dash.recent"))} <small>${esc(t("dash.recentHint"))}</small></h2><div style="overflow:auto"><table class="dash-table"><thead><tr><th>${esc(t("rec.form"))}</th><th>${esc(t("rec.no"))}</th><th>${esc(t("rec.date"))}</th><th>${esc(t("rec.party"))}</th><th>${esc(t("rec.project"))}</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  $("#title").textContent = t("dash.title"); $("#photoTools").hidden = true; $("#btnImport").hidden = true; updatePageInfo();
  $("#pages").replaceChildren(); LAYOUT.sig = ""; renderNav();
  setDirty(false); $("#state").textContent = ""; fit();
}
async function dashShowForm(id) { if (!(await guard())) return; await openForm(id, null); }
async function newDocument() { await dashShowForm((cur && FORMS[cur.form] && !document.body.classList.contains("dashboard-mode")) ? cur.form : (ORDER.find(formOn) || "MR")); }
function openRecordById(id) { const r = records.find(x => x.id === id); if (r) return guard().then(ok => ok && openForm(r.form, r)); }

/* ---------- records / trash dialog ---------- */
function showRecords(filterForm, pickCb) {
  const dlg = $("#dlg"), q = $("#q"), trashOn = $("#showTrash");
  $("#dlgTitle").textContent = pickCb ? t("rec.pick", { form: formName(filterForm) }) : t("rec.title");
  $("#fform").innerHTML = `<option value="">${esc(t("rec.allForms"))}</option>` + ORDER.map(k => `<option value="${k}" ${k === filterForm ? "selected" : ""}>${esc(formName(k))}</option>`).join("");
  $("#fform").disabled = !!pickCb; q.value = ""; trashOn.checked = false; $("#trashWrap").hidden = !!pickCb;
  const draw = () => {
    const f = $("#fform").value, s = q.value.trim().toLowerCase(), tr = trashOn.checked, src = tr ? trashed : records;
    const list = src.filter(r => (!f || r.form === f) && (!s || JSON.stringify(r.data).toLowerCase().includes(s) || String(r.no).toLowerCase().includes(s)))
      .sort((a, b) => ((tr ? b.deletedAt : b.updated) || "").localeCompare((tr ? a.deletedAt : a.updated) || ""));
    $("#rows").innerHTML = list.length ? list.map(r => `<tr data-id="${esc(r.id)}"><td>${esc(formName(r.form))}</td><td class="serial">${esc(r.no)}</td><td class="ltr">${esc(r.date)}</td><td>${esc(partyOf(r.data))}</td><td>${esc(r.data.project || "")}</td><td class="ltr small">${esc(fmtStamp(tr ? r.deletedAt : r.updated))}</td>
      <td class="act">${pickCb ? `<button data-a="pick">${esc(t("rec.pickBtn"))}</button>` : tr ? `<button data-a="restore">${esc(t("rec.restore"))}</button><button data-a="purge" class="red">${esc(t("rec.purge"))}</button>` : `<button data-a="open">${esc(t("rec.open"))}</button><button data-a="dup">${esc(t("rec.dup"))}</button><button data-a="del" class="red">${esc(t("rec.del"))}</button>`}</td></tr>`).join("")
      : `<tr><td colspan="7" class="empty">${esc(t("rec.none"))}</td></tr>`;
    $("#count").textContent = t("rec.count", { n: list.length }) + (tr ? " — " + t("rec.trashNote", { d: TRASH_DAYS }) : "");
    $("#emptyTrash").hidden = !tr || !trashed.length;
  };
  q.oninput = draw; $("#fform").onchange = draw; trashOn.onchange = draw;
  $("#emptyTrash").onclick = async () => { if (await uiConfirm(t("rec.emptyTrashConfirm", { n: trashed.length }), { danger: true, ok: t("rec.emptyTrash") })) { await DB.purgeTrash(null); await reloadCache(); draw(); } };
  const rowAction = async e => {
    const b = e.target.closest("button"); if (!b) return;
    const id = b.closest("tr").dataset.id, a = b.dataset.a, r = (trashOn.checked ? trashed : records).find(x => x.id === id); if (!r) return;
    if (a === "open") { if (!(await guard())) return; dlg.close(); await openForm(r.form, r); }
    else if (a === "dup") { if (!(await guard())) return; dlg.close(); await duplicateRecord(r); }
    else if (a === "del") {
      if (!(await uiConfirm(t("rec.delConfirm", { form: formName(r.form), no: r.no || "" }), { danger: true, ok: t("rec.del") }))) return;
      await DB.deleteRecord(r.id); await removeRecFile(r); await reloadCache();
      if (cur && cur.id === r.id) { becomeNewDocument(); setDirty(true); }
      draw(); toast(t("rec.deleted"));
    } else if (a === "restore") {
      try { await DB.restoreRecord(r.id); }
      catch (err) { if (err.code === "duplicate") { const nn = nextNoFor(r.form, records); if (await uiConfirm(t("rec.restoreRenumber", { no: r.no, next: nn }), { ok: t("rec.renumber") })) await DB.restoreRecord(r.id, nn); else return; } else { uiAlert(String(err.message || err)); return; } }
      await reloadCache(); draw(); toast(t("rec.restored"));
    } else if (a === "purge") {
      if (await uiConfirm(t("rec.purgeConfirm"), { danger: true, ok: t("rec.purge") })) { await DB.purgeOne(r.id); await reloadCache(); draw(); }
    } else if (a === "pick") { dlg.close(); pickCb(r); }
  };
  $("#rows").onclick = e => rowAction(e).catch(err => { console.error(err); uiAlert(t("rec.fail", { msg: (err && (err.message || err.code)) || String(err) })); });   // a failed delete / restore / purge says so instead of doing nothing
  draw(); dlg.showModal();
}
async function duplicateRecord(r) {
  await openForm(r.form, null);
  const d = deepClone(r.data), no = cur.data.no;
  delete d.photos; for (const k of Object.keys(d)) if (k.startsWith("pcap.")) delete d[k];
  Object.assign(cur.data, d, { no, date: today() });
  for (const k of Object.keys(cur.data)) if (k.startsWith("sig.")) delete cur.data[k];
  const src = await DB.getPhotos(r.data.photos || []);
  for (const p of src) { const id = uid("p"); cur.photos.push({ id, blob: p.blob, url: URL.createObjectURL(p.blob), w: p.w, h: p.h, mime: p.mime, size: p.size, isNew: true }); if (r.data["pcap." + p.id]) cur.data["pcap." + id] = r.data["pcap." + p.id]; }
  syncPhotoIds(); await layoutForm(true); calc(); setDirty(true); updateTitle(); fit();
}

/* ---------- import items from an earlier document (MR → PO → GRN / PAY) ---------- */
function importFrom(src) {
  const d = cur.data, s = src.data, rows = formBlock(cur.form, "table").n;
  const items = []; for (let r = 0; r < 20; r++) { const it = {}; for (const k of ["item", "spec", "unit", "qty", "price", "desc"]) if (s[`items.${r}.${k}`]) it[k] = s[`items.${r}.${k}`]; if (Object.keys(it).length) items.push(it); }
  for (const k of Object.keys(d)) if (k.startsWith("items.")) delete d[k];
  if (cur.form === "PO") { d.mr = s.no; d.project = s.project || d.project; d.delloc = s.location || d.delloc; items.slice(0, rows).forEach((it, r) => { for (const k of ["item", "spec", "unit", "qty"]) if (it[k]) d[`items.${r}.${k}`] = it[k]; }); }
  if (cur.form === "GRN") { d.po = s.no; d.project = s.project || d.project; d.supplier = s.supplier || ""; d.location = s.delloc || d.location; items.slice(0, rows).forEach((it, r) => { d[`items.${r}.item`] = [it.item, it.spec].filter(Boolean).join(" — "); if (it.unit) d[`items.${r}.unit`] = it.unit; if (it.qty) d[`items.${r}.qdn`] = it.qty; }); }
  if (cur.form === "PAY") {
    d.project = s.project || d.project; d.beneficiary = s.supplier || d.beneficiary;
    items.slice(0, rows).forEach((it, r) => { d[`items.${r}.desc`] = [it.item, it.spec].filter(Boolean).join(" — "); if (it.qty) d[`items.${r}.qty`] = it.qty; if (it.price) d[`items.${r}.price`] = String(Math.round(num(it.price) * (1 + settings.vat / 100) * 10000) / 10000); });
    d.notes = (d.notes ? d.notes + " " : "") + t("imp.poRef", { no: s.no });
  }
  paint(); calc(); setDirty(true);
  if (items.length > rows) uiAlert(t("imp.truncated", { total: items.length, rows }));
  else toast(t("imp.done", { no: src.no }));
}

/* ---------- site visits log ---------- */
function showVisits() {
  const dlg = $("#dlgVisits"), rowsAll = () => visitRows(records);
  const projs = [...new Set(rowsAll().map(v => v.project).filter(Boolean))].sort();
  $("#vproj").innerHTML = `<option value="">${esc(t("visits.allProjects"))}</option>` + projs.map(p => `<option>${esc(p)}</option>`).join("");
  $("#vq").value = ""; $("#vfrom").value = ""; $("#vto").value = "";
  const draw = () => {
    const s = $("#vq").value.trim().toLowerCase(), p = $("#vproj").value, from = $("#vfrom").value, to = $("#vto").value;
    const list = rowsAll().filter(v => (!p || v.project === p) && (!from || v.date >= from) && (!to || v.date <= to) && (!s || [v.no, v.project, v.location, v.subject, v.by, v.attendees].join(" ").toLowerCase().includes(s)));
    const all = rowsAll(), month = today().slice(0, 7);
    $("#vstats").innerHTML = `<span><b>${all.length}</b> ${esc(t("visits.total"))}</span><span><b>${all.filter(v => v.date.startsWith(month)).length}</b> ${esc(t("visits.thisMonth"))}</span><span><b>${all.reduce((a, v) => a + v.photos, 0)}</b> ${esc(t("visits.photos"))}</span><span><b>${all.reduce((a, v) => a + v.findings, 0)}</b> ${esc(t("visits.findings"))}</span><span><b>${projs.length}</b> ${esc(t("visits.projects"))}</span>`;
    $("#vrows").innerHTML = list.length ? list.map(v => `<tr data-id="${esc(v.id)}" tabindex="0"><td class="serial">${esc(v.no)}</td><td class="ltr">${esc(v.date)}</td><td>${esc(v.project)}</td><td>${esc(v.location)}</td><td>${esc(v.subject)}</td><td>${esc(v.by)}</td><td class="ltr">${v.findings}</td><td class="ltr">${v.photos}</td></tr>`).join("") : `<tr><td colspan="8" class="empty">${esc(t("visits.none"))}</td></tr>`;
    $("#vcount").textContent = t("rec.count", { n: list.length });
  };
  ["#vq", "#vproj", "#vfrom", "#vto"].forEach(s => { $(s).oninput = draw; $(s).onchange = draw; });
  $("#vrows").onclick = async e => { const tr = e.target.closest("tr[data-id]"); if (tr) { dlg.close(); await openRecordById(tr.dataset.id); } };
  $("#vrows").onkeydown = e => { if (e.key === "Enter") { const tr = e.target.closest("tr[data-id]"); if (tr) tr.click(); } };
  $("#vNew").onclick = async () => { dlg.close(); await dashShowForm("SVR"); };
  $("#vCsv").onclick = () => download(`${t("visits.file")}_${today()}.csv`, "﻿" + buildVisitsCSV(records, visitLabels()), "text/csv;charset=utf-8");
  $("#vSql").onclick = () => exportSQL();
  draw(); dlg.showModal();
}
const visitLabels = () => ({ no: t("rec.no"), date: t("rec.date"), project: t("rec.project"), location: t("visits.location"), subject: t("visits.subject"), by: t("visits.by"), weather: t("visits.weather"), attendees: t("visits.attendees"), findings: t("visits.findings"), photos: t("visits.photos"), updated: t("rec.updated") });

/* ---------- download helper ---------- */
function download(name, content, type) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function exportCSV() {
  download(`${t("csv.file")}_${today()}.csv`, "﻿" + buildRegisterCSV(records, { form: t("rec.form"), no: t("rec.no"), date: t("rec.date"), project: t("rec.project"), party: t("rec.party"), total: t("csv.total"), updated: t("rec.updated") }), "text/csv;charset=utf-8");
}
function exportSQL() { download(`sanad_${today()}.sql`, buildSQL(records, { app: t("app.name"), date: today() }), "application/sql;charset=utf-8"); }
