/* ============================================================================
 * Application — interface: editing events, ribbon, zoom (touch pinch / wheel /
 * buttons), built-in manual, wiring of every button, and start-up.
 * ========================================================================== */
const docOpen = () => !!cur && !document.body.classList.contains("dashboard-mode");

/* ---------------------------------------------------------------------------
 * Editing events (fields live inside #pages as contenteditable elements)
 * ------------------------------------------------------------------------- */
const inPages = el => el && el.closest && el.closest("#pages");
const isField = el => el && el.dataset && el.dataset.k && inPages(el) && el.isContentEditable;
const bindNo = () => { $$("#pages [data-bind]").forEach(el => { el.textContent = cur.data[el.dataset.bind] || ""; }); };

document.addEventListener("input", e => {
  const el = e.target; if (!cur || !isField(el)) return;
  const k = el.dataset.k; cur.data[k] = fieldRead(el);
  el.classList.remove("input-invalid");
  calc(); setDirty(true);
  if (k === "no") { bindNo(); updateTitle(); }
  if (FORMS[cur.form].paginate) relayoutSoon();
});
document.addEventListener("focusin", e => {
  const el = e.target; if (!cur || !isField(el)) return;
  const td = el.closest("td"); if (td) td.classList.add("input-active");
  if (el.dataset.k === "iban" && !el.textContent.trim()) { el.textContent = "SA"; cur.data.iban = "SA"; }
});
document.addEventListener("focusout", e => {
  const el = e.target; if (!cur || !isField(el)) return;
  const td = el.closest("td"); if (td) td.classList.remove("input-active");
  let v = fieldRead(el);
  if (el.dataset.k === "iban") v = normalizeIban(v);
  else if (el.classList.contains("ltr")) v = normDigits(v);
  if (v !== fieldRead(el)) { el.textContent = v; cur.data[el.dataset.k] = v; calc(); setDirty(true); }
});
document.addEventListener("paste", e => {
  const el = e.target; if (!cur || !isField(el)) return;
  const files = e.clipboardData && e.clipboardData.files;
  if (files && files.length && hasBlock(cur.form, "photos") && [...files].some(f => f.type.startsWith("image/"))) { e.preventDefault(); addPhotoFiles(files); return; }
  e.preventDefault();
  let text = e.clipboardData.getData("text/plain") || "";
  if (el.dataset.k === "iban") { text = normalizeIban(text); el.textContent = text; cur.data.iban = text; el.classList.remove("input-invalid"); setDirty(true); return; }
  if (!el.dataset.ml) text = text.replace(/\s*[\r\n]+\s*/g, " ");
  document.execCommand("insertText", false, text);
});
document.addEventListener("keydown", e => {
  const el = e.target;
  if (isField(el) && e.key === "Enter" && !e.isComposing) {
    if (el.dataset.ml && !e.ctrlKey && !e.metaKey) return;      // multi-line field: Enter = new line
    e.preventDefault(); focusRelative(el, e.shiftKey ? -1 : 1); return;
  }
  const mod = e.ctrlKey || e.metaKey, key = (e.key || "").toLowerCase();
  if (mod && key === "s") { e.preventDefault(); if (docOpen()) save(); }
  else if (mod && key === "p") { e.preventDefault(); doPrint(); }
  else if (e.key === "F1") { e.preventDefault(); showHelp(); }
  else if ((e.key === " " || e.key === "Enter") && el.classList && el.classList.contains("opt") && inPages(el)) { e.preventDefault(); toggleOpt(el); }
});
function toggleOpt(o) {
  if (!cur) return;
  const k = o.dataset.ok, v = o.dataset.ov, d = cur.data;
  if (o.dataset.multi) { const a = Array.isArray(d[k]) ? d[k] : []; d[k] = a.includes(v) ? a.filter(x => x !== v) : [...a, v]; }
  else d[k] = d[k] === v ? "" : v;
  paint(); calc(); setDirty(true);
}
document.addEventListener("click", async e => {
  const o = e.target.closest("#pages .opt"); if (o) { toggleOpt(o); return; }
  const pb = e.target.closest("#pages [data-photo-act]");
  if (pb && cur) {
    const id = pb.closest("[data-photo]").dataset.photo, act = pb.dataset.photoAct;
    if (act === "remove") removePhoto(id); else movePhoto(id, act);
    await layoutForm(true); fit(); return;
  }
  const lg = e.target.closest('[data-act="logo"]'); if (lg) $("#logoPick").click();
});
$("#logoPick").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try { settings.logo = await logoFromFile(f); saveSettings(); applySettings(); toast(t("set.saved")); } catch (err) { uiAlert(t("set.logoFail")); }
});

/* photos: pick / camera / drag & drop */
function bindPhotos() {
  $("#btnPhotoAdd").onclick = () => $("#photoFile").click();
  $("#btnPhotoCam").onclick = () => $("#photoCam").click();
  $("#btnPhotoClear").onclick = () => { if (cur) clearPhotos(); };
  for (const id of ["photoFile", "photoCam"]) $("#" + id).onchange = async e => { const fs = [...e.target.files]; e.target.value = ""; if (fs.length) await addPhotoFiles(fs); };
  const stage = $("#stage");
  stage.addEventListener("dragover", e => { if (docOpen() && hasBlock(cur.form, "photos") && [...(e.dataTransfer.types || [])].includes("Files")) { e.preventDefault(); stage.classList.add("dropping"); } });
  stage.addEventListener("dragleave", e => { if (e.target === stage) stage.classList.remove("dropping"); });
  stage.addEventListener("drop", e => { stage.classList.remove("dropping"); if (docOpen() && hasBlock(cur.form, "photos") && e.dataTransfer.files.length) { e.preventDefault(); addPhotoFiles(e.dataTransfer.files); } });
}

/* ---------------------------------------------------------------------------
 * Print
 * ------------------------------------------------------------------------- */
function doPrint() {
  if (!docOpen()) { toast(t("msg.openFirst")); return; }
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const old = document.title; document.title = cur.data.no || formName(cur.form);
  window.print(); document.title = old;
}

/* ---------------------------------------------------------------------------
 * Zoom — buttons, Ctrl+wheel / trackpad pinch, touch pinch with pan, double-tap
 * `#pages` is scaled with a transform; `#zw` is sized to the scaled result so
 * scrolling and the scroll-bars behave. Pages themselves are never resized.
 * ------------------------------------------------------------------------- */
const ZOOM = { mode: "fit", s: 1, min: 0.25, max: 4 };
function applyScale(s) {
  const p = $("#pages"), zw = $("#zw"), w = p.offsetWidth, h = p.offsetHeight;
  ZOOM.s = s; p.style.transform = `scale(${s})`; zw.style.width = w * s + "px"; zw.style.height = h * s + "px";
  $("#zFit").textContent = Math.round(s * 100) + "%";
}
function fit() {
  const p = $("#pages"), w = p.offsetWidth; if (!w) { $("#zw").style.width = "0"; $("#zw").style.height = "0"; return; }
  const avail = $("#stage").clientWidth - 16;
  applyScale(clamp(ZOOM.mode === "fit" ? Math.min(1, avail / w) : ZOOM.mode, ZOOM.min, ZOOM.max));
}
/** Set the zoom so the content point (ux, uy) — in unscaled page units — sits under the screen point (fx, fy). */
function zoomAnchored(s, ux, uy, fx, fy) {
  const stage = $("#stage"), zw = $("#zw");
  ZOOM.mode = clamp(s, ZOOM.min, ZOOM.max); applyScale(ZOOM.mode);
  const r = zw.getBoundingClientRect();
  stage.scrollLeft += (r.left + ux * ZOOM.mode) - fx; stage.scrollTop += (r.top + uy * ZOOM.mode) - fy;
}
function zoomAt(s, fx, fy) {
  const stage = $("#stage"), sr = stage.getBoundingClientRect(), r = $("#zw").getBoundingClientRect();
  if (fx == null) { fx = sr.left + sr.width / 2; fy = sr.top + sr.height / 2; }
  zoomAnchored(s, (fx - r.left) / ZOOM.s, (fy - r.top) / ZOOM.s, fx, fy);
}
function bindZoom() {
  const stage = $("#stage");
  $("#zIn").onclick = () => zoomAt(ZOOM.s * 1.15);
  $("#zOut").onclick = () => zoomAt(ZOOM.s / 1.15);
  $("#zFit").onclick = () => { ZOOM.mode = "fit"; fit(); stage.scrollTo({ top: 0, left: 0 }); };
  window.addEventListener("resize", () => { if (ZOOM.mode === "fit") fit(); });
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => fit()).observe($("#pages"));

  stage.addEventListener("wheel", e => {
    if (!(e.ctrlKey || e.metaKey)) return;       // plain wheel = scroll; Ctrl+wheel and trackpad pinch = zoom
    e.preventDefault(); zoomAt(ZOOM.s * Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY);
  }, { passive: false });

  // touch: two fingers = pinch (+ pan); double-tap = fit ⇄ 100 %
  const ptrs = new Map(); let pinch = null, tap = null;
  const two = () => { const [a, b] = [...ptrs.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  stage.addEventListener("pointerdown", e => {
    if (e.pointerType !== "touch") return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) { const m = two(), r = $("#zw").getBoundingClientRect(); pinch = { d0: m.d, s0: ZOOM.s, ux: (m.x - r.left) / ZOOM.s, uy: (m.y - r.top) / ZOOM.s, moved: false }; tap = null; }
  });
  stage.addEventListener("pointermove", e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && ptrs.size === 2) { const m = two(); pinch.moved = true; zoomAnchored(pinch.s0 * m.d / pinch.d0, pinch.ux, pinch.uy, m.x, m.y); }
  });
  const end = e => {
    if (!ptrs.has(e.pointerId)) return;
    const wasPinch = !!pinch; ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null;
    if (e.type !== "pointerup" || wasPinch || ptrs.size) return;
    const el = e.target, editable = el.isContentEditable || (el.closest && el.closest("button,input,select,textarea,a,.opt"));
    const now = Date.now();
    if (tap && now - tap.t < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 28 && !editable) {
      const r = $("#zw").getBoundingClientRect(), ux = (e.clientX - r.left) / ZOOM.s, uy = (e.clientY - r.top) / ZOOM.s;
      const fitS = Math.min(1, ($("#stage").clientWidth - 16) / ($("#pages").offsetWidth || 1)), zoomedIn = ZOOM.s > fitS * 1.05;
      if (zoomedIn) { ZOOM.mode = "fit"; fit(); } else zoomAnchored(Math.max(1.6, fitS * 1.8), ux, uy, e.clientX, e.clientY);
      tap = null;
    } else tap = { t: now, x: e.clientX, y: e.clientY };
  };
  stage.addEventListener("pointerup", end); stage.addEventListener("pointercancel", end);
  // keep the browser from panning/zooming the page while two fingers are on the stage
  stage.addEventListener("touchmove", e => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
}

/* ---------------------------------------------------------------------------
 * Ribbon (Word-style tool bar)
 * ------------------------------------------------------------------------- */
const RIBBON_KEY = "sanad_ribbon_v1";
const ribbonDefault = () => ({ compact: false, accent: "", tabOrder: [], tabs: {}, hidden: [] });
let ribbonState = ribbonDefault();
const FORMAT_CMDS = ["bold", "italic", "underline", "strikeThrough", "fontName", "fontSize", "foreColor", "justifyRight", "justifyCenter", "justifyLeft", "justifyFull", "insertUnorderedList", "insertOrderedList", "removeFormat", "clear"];

function ribbonExec(cmd, value) {
  if (cmd === "save") return docOpen() ? save() : toast(t("msg.openFirst"));
  if (cmd === "print") return doPrint();
  if (cmd === "export") return openExport();
  if (cmd === "dashboard") return showDashboard();
  if (cmd === "records") return showRecords("");
  if (cmd === "zoomIn") return $("#zIn").click();
  if (cmd === "zoomOut") return $("#zOut").click();
  if (cmd === "zoomFit") return $("#zFit").click();
  if (cmd === "fullscreen") return document.fullscreenElement ? document.exitFullscreen() : (document.documentElement.requestFullscreen && document.documentElement.requestFullscreen());
  if (cmd === "spellcheck") { if (!docOpen()) return toast(t("msg.openFirst")); return validateCurrent() ? toast(t("rb.reviewOk")) : undefined; }
  const target = document.activeElement && document.activeElement.closest && document.activeElement.closest('#pages [contenteditable]:not([contenteditable="false"])');
  if (["insertDate", "insertLine", ...FORMAT_CMDS].includes(cmd)) {
    if (!docOpen() || !target) return toast(t("rb.pickField"));
    if (cmd !== "insertDate" && FORMS[cur.form].paginate) return toast(t("rb.noFormatPaged"));
  }
  if (cmd === "insertDate") { document.execCommand("insertText", false, today()); return; }
  if (cmd === "insertLine") { document.execCommand("insertText", false, "—————"); return; }
  if (cmd === "clear") { document.execCommand("removeFormat", false, null); return; }
  document.execCommand("styleWithCSS", false, true);
  document.execCommand(cmd, false, value || null);
  if (cur && target) setDirty(true);
}
function ribbonSelect(k) {
  const root = $("#wordRibbon");
  root.querySelectorAll("[data-ribbon-tab]").forEach(x => { const on = x.dataset.ribbonTab === k; x.classList.toggle("active", on); x.setAttribute("aria-selected", on); });
  root.querySelectorAll("[data-ribbon-panel]").forEach(x => x.classList.toggle("active", x.dataset.ribbonPanel === k));
}
function ribbonLoad() {
  const x = LS.get(RIBBON_KEY, null);
  if (x && typeof x === "object") ribbonState = { ...ribbonDefault(), ...x, tabs: x.tabs || {}, hidden: Array.isArray(x.hidden) ? x.hidden : [], tabOrder: Array.isArray(x.tabOrder) ? x.tabOrder : [] };
}
function ribbonApply() {
  const root = $("#wordRibbon"), bar = root.querySelector(".ribbon-tabs"), custom = $("#btnRibbonCustomize");
  root.classList.toggle("ribbon-compact", !!ribbonState.compact);
  if (ribbonState.accent) root.style.setProperty("--accent", ribbonState.accent); else root.style.removeProperty("--accent");
  const tabs = [...root.querySelectorAll("[data-ribbon-tab]")], base = tabs.map(x => x.dataset.ribbonTab);
  const order = ribbonState.tabOrder.filter(k => base.includes(k)); base.forEach(k => { if (!order.includes(k)) order.push(k); });
  order.forEach(k => bar.insertBefore(root.querySelector(`[data-ribbon-tab="${k}"]`), custom));
  tabs.forEach(tb => { const k = tb.dataset.ribbonTab, off = (ribbonState.tabs[k] || {}).visible === false; tb.hidden = off; root.querySelector(`[data-ribbon-panel="${k}"]`).hidden = off; });
  root.querySelectorAll(".ribbon-group").forEach(g => { g.hidden = ribbonState.hidden.includes(g.dataset.ribbonGroup); });
  const act = root.querySelector("[data-ribbon-tab].active");
  if (!act || act.hidden) { const first = tabs.find(x => !x.hidden); if (first) ribbonSelect(first.dataset.ribbonTab); }
}
function ribbonBuildCustomize() {
  const root = $("#wordRibbon"), box = $("#ribbonCustomizeList");
  const keys = [...root.querySelectorAll("[data-ribbon-tab]")].map(x => x.dataset.ribbonTab);
  box.innerHTML = keys.map(k => {
    const groups = [...root.querySelectorAll(`[data-ribbon-panel="${k}"] .ribbon-group`)], vis = (ribbonState.tabs[k] || {}).visible !== false;
    return `<div class="ribbon-custom-item" data-tab="${k}"><div class="rc-head"><label><input type="checkbox" data-tab-vis ${vis ? "checked" : ""}> <b>${esc(t("rb.tab." + k))}</b></label><span><button type="button" data-up aria-label="${esc(t("rb.up"))}">▲</button><button type="button" data-down aria-label="${esc(t("rb.down"))}">▼</button></span></div>
    <div class="rc-groups">${groups.map(g => `<label><input type="checkbox" data-group="${g.dataset.ribbonGroup}" ${ribbonState.hidden.includes(g.dataset.ribbonGroup) ? "" : "checked"}> ${esc(g.querySelector(".ribbon-group-label").textContent)}</label>`).join("")}</div></div>`;
  }).join("");
  $("#ribbonCompact").checked = !!ribbonState.compact; $("#ribbonAccent").value = ribbonState.accent || "#232c86";
}
function ribbonInit() {
  const root = $("#wordRibbon");
  root.querySelectorAll("[data-ribbon-panel]").forEach(p => p.querySelectorAll(".ribbon-group").forEach((g, i) => { g.dataset.ribbonGroup = p.dataset.ribbonPanel + "-g" + i; }));
  ribbonLoad(); ribbonApply();
  root.querySelectorAll("[data-ribbon-tab]").forEach(tab => { tab.onclick = () => ribbonSelect(tab.dataset.ribbonTab); });
  root.addEventListener("mousedown", e => { if (e.target.closest("[data-ribbon-cmd]") && !e.target.closest("select,input")) e.preventDefault(); });
  root.addEventListener("click", e => { const b = e.target.closest("[data-ribbon-cmd]"); if (!b || b.tagName === "SELECT" || b.tagName === "INPUT") return; ribbonExec(b.dataset.ribbonCmd); });
  root.addEventListener("change", e => { const b = e.target.closest("[data-ribbon-cmd]"); if (b) ribbonExec(b.dataset.ribbonCmd, b.value); });
  const list = $("#ribbonCustomizeList");
  $("#btnRibbonCustomize").onclick = () => { ribbonBuildCustomize(); $("#dlgRibbonCustomize").showModal(); };
  list.addEventListener("click", e => {
    const item = e.target.closest(".ribbon-custom-item"); if (!item) return;
    if (e.target.closest("[data-up]") && item.previousElementSibling) item.parentNode.insertBefore(item, item.previousElementSibling);
    else if (e.target.closest("[data-down]") && item.nextElementSibling) item.parentNode.insertBefore(item.nextElementSibling, item);
  });
  $("#ribbonSave").onclick = () => {
    const next = { compact: $("#ribbonCompact").checked, accent: $("#ribbonAccent").value === "#232c86" ? "" : $("#ribbonAccent").value, tabOrder: [], tabs: {}, hidden: [] };
    list.querySelectorAll(".ribbon-custom-item").forEach(it => {
      const k = it.dataset.tab; next.tabOrder.push(k); next.tabs[k] = { visible: it.querySelector("[data-tab-vis]").checked };
      it.querySelectorAll("[data-group]").forEach(c => { if (!c.checked) next.hidden.push(c.dataset.group); });
    });
    if (!Object.values(next.tabs).some(x => x.visible)) next.tabs[next.tabOrder[0]].visible = true;
    ribbonState = next; LS.set(RIBBON_KEY, ribbonState); ribbonApply(); $("#dlgRibbonCustomize").close(); toast(t("rb.saved"));
  };
  $("#ribbonReset").onclick = () => { ribbonState = ribbonDefault(); LS.del(RIBBON_KEY); ribbonApply(); ribbonBuildCustomize(); toast(t("rb.resetDone")); };
}

/* ---------------------------------------------------------------------------
 * Built-in manual (generated at build time from the same sources as docs/MANUAL.*)
 * ------------------------------------------------------------------------- */
const MANUAL = typeof MANUAL_DATA !== "undefined" ? MANUAL_DATA : { ar: [], en: [] };
const APP_INFO = typeof APP_META !== "undefined" ? APP_META : { version: "dev", name: "Sanad" };
function showHelp(topic) {
  const dlg = $("#dlgHelp"), secs = MANUAL[LANG] && MANUAL[LANG].length ? MANUAL[LANG] : (MANUAL.en || []);
  $("#helpToc").innerHTML = secs.map(s => `<a href="#h-${esc(s.id)}" data-sec="${esc(s.id)}">${esc(s.title)}</a>`).join("");
  $("#helpBody").innerHTML = secs.map(s => `<section id="h-${esc(s.id)}" data-sec="${esc(s.id)}">${s.html}</section>`).join("");
  $("#helpVer").textContent = t("help.version", { v: APP_INFO.version });
  $("#helpQ").value = "";
  const filter = () => {
    const q = $("#helpQ").value.trim().toLowerCase(); let n = 0;
    $$("#helpBody section").forEach(sec => { const hit = !q || sec.textContent.toLowerCase().includes(q); sec.hidden = !hit; if (hit) n++; });
    $$("#helpToc a").forEach(a => { a.hidden = $(`#h-${CSS.escape(a.dataset.sec)}`).hidden; });
    $("#helpNone").hidden = n > 0;
  };
  $("#helpQ").oninput = filter; filter();
  const jump = e => { const a = e.target.closest("a[data-sec]"); if (!a) return; e.preventDefault(); const s = $(`#h-${CSS.escape(a.dataset.sec)}`); if (s) { s.hidden = false; s.scrollIntoView({ block: "start" }); } };
  $("#helpToc").onclick = jump; $("#helpBody").onclick = jump;       // the table of contents and links inside the text
  if (!dlg.open) dlg.showModal();
  if (topic) { const s = $(`#h-${CSS.escape(topic)}`); if (s) s.scrollIntoView(); }
}

/* ---------------------------------------------------------------------------
 * Wiring
 * ------------------------------------------------------------------------- */
function openExport() { if (!docOpen()) return toast(t("msg.openFirst")); $("#dlgExp").showModal(); }
function dashAction(a) {
  if (a === "new") return dashShowForm(ORDER.find(formOn) || "MR");
  if (a === "records") return showRecords("");
  if (a === "visits") return showVisits();
  if (a === "backup") return backup();
  if (a === "db") return showDbHealth();
  if (a === "settings") return showSettings();
  if (a === "help") return showHelp();
}
function bindUI() {
  const menu = on => { $(".side").classList.toggle("open", on); $("#shade").classList.toggle("on", on); };
  $("#btnMenu").onclick = () => menu(true);
  $("#shade").onclick = () => menu(false);
  $(".side").addEventListener("click", e => { if (e.target.closest("button")) setTimeout(() => menu(false), 50); });
  $(".nav").onclick = async e => { const b = e.target.closest("button[data-form]"); if (b) await dashShowForm(b.dataset.form); };
  $("#btnDash").onclick = $("#sideDash").onclick = () => showDashboard();
  $("#btnNew").onclick = () => newDocument();
  $("#btnSave").onclick = () => { if (docOpen()) save(); else toast(t("msg.openFirst")); };
  $("#btnPrint").onclick = $("#btnFormPrint").onclick = doPrint;
  $("#btnExport").onclick = $("#btnFormExport").onclick = openExport;
  $("#btnRecords").onclick = () => showRecords("");
  $("#btnVisits").onclick = () => showVisits();
  $("#btnImport").onclick = () => { if (!cur) return; const f = FORMS[cur.form].from[0]; if (!records.some(r => r.form === f)) return uiAlert(t("imp.none", { form: formName(f) })); showRecords(f, importFrom); };
  $("#btnBackup").onclick = backup;
  $("#btnRestore").onclick = () => $("#file").click();
  $("#file").onchange = async e => { const f = e.target.files[0]; e.target.value = ""; if (f) await restoreFile(f); };
  $("#btnCSV").onclick = exportCSV;
  $("#btnSql").onclick = exportSQL;
  $("#btnSet").onclick = () => showSettings();
  $("#btnDb").onclick = () => showDbHealth();
  $("#btnHelp").onclick = () => showHelp();
  $("#btnLang").onclick = () => { settings.lang = LANG === "ar" ? "en" : "ar"; saveSettings(); applySettings(); };
  $("#btnDir").onclick = connectDir;
  $("#dlgExp").addEventListener("click", e => { const b = e.target.closest("[data-fmt]"); if (!b) return; $("#dlgExp").close(); exportAs(b.dataset.fmt.split(",")); });
  $("#dbBody").addEventListener("click", e => { const b = e.target.closest("[data-dbact]"); if (b && !b.disabled) dbAction(b.dataset.dbact); });
  $("#dashboard").addEventListener("click", e => {
    const ty = e.target.closest(".dash-type"); if (ty) return dashShowForm(ty.dataset.form);
    const ac = e.target.closest("[data-action]"); if (ac) return dashAction(ac.dataset.action);
    const row = e.target.closest("tr[data-rec]"); if (row) return openRecordById(row.dataset.rec);
  });
  $("#dashboard").addEventListener("keydown", e => { if (e.key === "Enter") { const row = e.target.closest("tr[data-rec]"); if (row) openRecordById(row.dataset.rec); } });
  document.querySelectorAll("dialog .close").forEach(b => { b.onclick = () => b.closest("dialog").close(); });
  window.addEventListener("beforeunload", e => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveDraft(); });
  window.addEventListener("pagehide", () => { saveDraft(); });
  bindZoom(); bindPhotos();
}

/* ---------------------------------------------------------------------------
 * Start-up
 * ------------------------------------------------------------------------- */
async function boot() {
  settings = loadSettings();
  setLang(settings.lang || detectLang());
  document.body.classList.add("dashboard-mode");
  ribbonInit(); renderNav(); renderBrand(); bindUI();
  try {
    await DB.open(); dbReady = true; initTabSync();
    DB.purgeTrash().catch(() => { }); DB.trimAudit().catch(() => { });
    await reloadCache();
  } catch (e) {
    dbReady = false; console.error(e);
    uiAlert(e && e.code === "blocked" ? t("db.blocked") : t("db.failedOpen", { msg: (e && (e.message || e.code)) || "" }));
  }
  showBackupState(); initDir();
  if (dbReady) await migrateLegacy(false);
  if (!settings.firstRunDone) {
    if (!records.length) await showSetup(); else { settings.firstRunDone = true; saveSettings(); }
  }
  if (!settings.lang) { settings.lang = LANG; saveSettings(); }
  let resumed = false; if (dbReady) resumed = await offerDraft();
  if (!resumed) await showDashboard();
  fit(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  window.__sanadReady = true;
}
boot().catch(e => { console.error(e); uiAlert(String(e && e.message || e)); });
