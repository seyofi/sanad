/* ============================================================================
 * Application — data safety: backup / restore, migration from the earlier
 * version, settings, first-run setup, database health, multi-tab sync.
 * ========================================================================== */

/* ---------------------------------------------------------------------------
 * Backup file (v2): one JSON document with settings, documents, trash and photos
 * (photos as data-URLs). The last member is a checksum of everything before it,
 * so a truncated / damaged file is detected before it can touch the database.
 * ------------------------------------------------------------------------- */
const BACKUP_APP = "sanad", BACKUP_V = 2, CK_TAG = ',"checksum":"';

async function buildBackup() {
  const all = await DB.exportAll(), hs = new Hasher(), parts = [];
  const push = s => { hs.update(s); parts.push(s); };
  push(`{"app":"${BACKUP_APP}","v":${BACKUP_V},"exported":${JSON.stringify(nowISO())},"settings":${JSON.stringify(settings)},"records":${JSON.stringify(all.records)},"trash":${JSON.stringify(all.trash)},"photos":[`);
  let first = true;
  for (const p of all.photos) {
    const data = await blobToDataUrl(p.blob);
    push((first ? "" : ",") + JSON.stringify({ id: p.id, recId: p.recId, mime: p.mime, w: p.w, h: p.h, size: p.size, data })); first = false;
  }
  push("]");
  parts.push(`${CK_TAG}${hs.digest()}"}`);
  return { blob: new Blob(parts, { type: "application/json" }), records: all.records.length, photos: all.photos.length };
}

/** true = checksum matches · false = damaged · null = file has no checksum (older versions) */
function verifyBackupText(text) {
  const i = text.lastIndexOf(CK_TAG); if (i < 0) return null;
  const m = /^([0-9a-f]+)"\}\s*$/.exec(text.slice(i + CK_TAG.length)); if (!m) return false;
  return hashText(text.slice(0, i)) === m[1];
}

function showBackupState() {
  const el = $("#bk"); if (!el) return;
  const lb = LS.get(KEY_BK, null), days = lb ? Math.floor((new Date(today()) - new Date(lb)) / 864e5) : null;
  el.textContent = lb ? t("bk.last", { d: lb }) : t("bk.never");
  const stale = (!lb && records.length) || (days != null && days >= settings.backupDays);
  el.className = stale ? "warn" : "";
  const badge = $("#bkBadge"); if (badge) badge.hidden = !stale;
}

async function backup() {
  if (!dbReady) return uiAlert(t("db.unavailable"));
  busy(t("backup.preparing"));
  try {
    const out = await buildBackup();
    download(`sanad-backup_${today()}.json`, out.blob);
    LS.set(KEY_BK, today()); try { await DB.setMeta("lastBackup", nowISO()); } catch (e) { /* the file is already saved */ }
    showBackupState(); toast(t("backup.done", { n: out.records, p: out.photos }), 3600);
  } catch (e) { console.error(e); uiAlert(t("backup.fail", { msg: e.message || String(e) })); }
  finally { busy(false); }
}

/** Restore from a backup (v2), an earlier-version backup, or a single document file. */
async function restoreFile(file) {
  if (!dbReady) return uiAlert(t("db.unavailable"));
  busy(t("restore.reading"));
  try {
    const text = await file.text();
    let j; try { j = JSON.parse(text); } catch (e) { throw new Error(t("restore.notJson")); }
    let list, trash = [], photoList = [], fromSettings = null;
    if (j && j.app === BACKUP_APP && Array.isArray(j.records)) {
      const sum = verifyBackupText(text);
      if (sum === false && !(await uiConfirm(t("restore.badChecksum"), { ok: t("restore.continueAnyway"), danger: true }))) return;
      list = j.records; trash = Array.isArray(j.trash) ? j.trash : []; photoList = Array.isArray(j.photos) ? j.photos : []; fromSettings = j.settings || null;
    } else if (j && j.app === "forms-system" && Array.isArray(j.records)) { list = j.records; fromSettings = j.settings || null; }
    else if (j && j.app === "forms-system" && j.form && j.data) list = [j];
    else throw new Error(t("restore.notBackup"));

    const batch = { records: [], trash: [], photos: [] }; let invalid = 0;
    for (const r0 of list) {
      const clean = sanitizeRecord(r0); if (!clean) { invalid++; continue; }
      const { record, photos } = await deflateRecord(clean); batch.records.push(record); batch.photos.push(...photos);
    }
    for (const r0 of trash) {
      const clean = sanitizeRecord(r0); if (!clean) { invalid++; continue; }
      const { record, photos } = await deflateRecord(clean);
      batch.trash.push({ ...record, deletedAt: typeof r0.deletedAt === "string" ? r0.deletedAt : nowISO() }); batch.photos.push(...photos);
    }
    for (const p of photoList) {
      if (!p || typeof p.id !== "string" || typeof p.recId !== "string" || !isDataUrl(p.data)) { invalid++; continue; }
      try { const blob = dataUrlToBlob(p.data); batch.photos.push({ id: p.id, recId: p.recId, mime: p.mime || blob.type, w: p.w | 0, h: p.h | 0, size: blob.size, blob }); } catch (e) { invalid++; }
    }
    const res = await DB.importBatch(batch, "restore");
    await reloadCache();
    if (fromSettings && typeof fromSettings === "object" && await uiConfirm(t("restore.askSettings"), { ok: t("restore.useSettings"), cancel: t("restore.keepSettings") })) {
      const keep = { lang: settings.lang, firstRunDone: true };
      settings = normalizeSettings({ ...fromSettings, ...keep }); saveSettings(); applySettings();
    }
    if (DIR.ok) syncFolder();
    let msg = t("restore.done", { added: res.added, updated: res.updated, skipped: res.skipped, photos: res.photos });
    if (res.conflicts.length) msg += "\n\n" + t("restore.conflicts", { n: res.conflicts.length, list: res.conflicts.slice(0, 6).map(c => c.no).join("، ") });
    if (invalid) msg += "\n" + t("restore.invalid", { n: invalid });
    await uiAlert(msg);
    if (document.body.classList.contains("dashboard-mode")) showDashboard();
  } catch (e) { console.error(e); await uiAlert(t("restore.fail", { msg: e.message || String(e) })); }
  finally { busy(false); }
}

/* ---------- documents saved by the earlier version (browser localStorage) ---------- */
async function migrateLegacy(manual) {
  const raw = LS.get(KEY_REC_LEGACY, null);
  if (!Array.isArray(raw) || !raw.length) { if (manual) await uiAlert(t("migrate.none")); return false; }
  if (!manual && await DB.meta("legacyAsked", false)) return false;
  await DB.setMeta("legacyAsked", nowISO());
  if (!(await uiConfirm(t("migrate.ask", { n: raw.length }), { ok: t("migrate.yes"), cancel: t("migrate.later") }))) return false;
  busy(t("migrate.running"));
  try {
    const batch = { records: [], photos: [] };
    for (const r0 of raw) { const clean = sanitizeRecord(r0); if (!clean) continue; const { record, photos } = await deflateRecord(clean); batch.records.push(record); batch.photos.push(...photos); }
    const res = await DB.importBatch(batch, "migrate"); await reloadCache();
    await DB.setMeta("legacyDone", nowISO()); busy(false);
    await uiAlert(t("migrate.done", { n: res.added + res.updated }));
    return true;
  } catch (e) { busy(false); console.error(e); await uiAlert(t("migrate.fail", { msg: e.message || String(e) })); return false; }
}

/* ---------- logo ---------- */
/** Read an image file as a small data-URL (PNG keeps transparency, anything else becomes JPEG). */
function logoFromFile(f) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = () => rej(fr.error);
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => rej(new Error("bad image"));
      img.onload = () => {
        const h = Math.min(300, img.height), c = document.createElement("canvas"); c.height = h; c.width = Math.max(1, Math.round(img.width * h / img.height));
        const x = c.getContext("2d"), png = /png/i.test(f.type);
        if (!png) { x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); }
        x.drawImage(img, 0, 0, c.width, c.height);
        res(png ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", .92));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(f);
  });
}

/* ---------------------------------------------------------------------------
 * Settings dialog
 * ------------------------------------------------------------------------- */
const chk = (id, on, label) => `<label class="chk"><input type="checkbox" id="${id}" ${on ? "checked" : ""}> <span>${label}</span></label>`;
const rad = (name, val, curv, label, sub) => `<label class="rad"><input type="radio" name="${name}" value="${val}" ${val === curv ? "checked" : ""}> <span><b>${label}</b>${sub ? `<small>${sub}</small>` : ""}</span></label>`;

function settingsHTML() {
  const s = settings, desk = isDesk();
  const tabs = ["general", "numbering", "forms", "output", "data"];
  return `<div class="tabs" role="tablist">${tabs.map((k, i) => `<button type="button" role="tab" data-tab="${i}" class="${i ? "" : "on"}">${esc(t("set.tab." + k))}</button>`).join("")}</div>
  <section data-pane="0" class="pane on">
   <div class="row"><div><label for="sLang">${esc(t("set.lang"))}</label><select id="sLang"><option value="ar" ${LANG === "ar" ? "selected" : ""}>العربية</option><option value="en" ${LANG === "en" ? "selected" : ""}>English</option></select></div>
   <div><label for="sWords">${esc(t("set.words"))}</label><select id="sWords">${["ar", "en", "both"].map(v => `<option value="${v}" ${s.wordsLang === v ? "selected" : ""}>${esc(t("set.words." + v))}</option>`).join("")}</select></div></div>
   <label for="sCompany">${esc(t("set.company"))}</label><input id="sCompany" value="${esc(s.company)}" autocomplete="off">
   <label for="sProjects">${esc(t("set.projects"))}</label><textarea id="sProjects" rows="3" placeholder="${esc(t("set.projectsPh"))}">${esc(s.projects.join("\n"))}</textarea>
   <label for="sProject">${esc(t("set.project"))}</label><select id="sProject">${s.projects.map(p => `<option ${p === s.project ? "selected" : ""}>${esc(p)}</option>`).join("")}<option value="" ${!s.project ? "selected" : ""}>${esc(t("set.none"))}</option></select>
   <label for="sUser">${esc(t("set.user"))}</label><input id="sUser" value="${esc(s.user)}" autocomplete="off">
   <label for="sFooter">${esc(t("set.footer"))}</label><input id="sFooter" value="${esc(s.footer)}" autocomplete="off">
   <div class="row"><div><label for="sVat">${esc(t("set.vat"))}</label><input id="sVat" type="number" step="0.01" min="0" max="100" value="${s.vat}"></div><div></div></div>
   <label>${esc(t("set.logo"))}</label>
   <div class="logo-row"><span class="logo-prev ${s.logo ? "" : "empty"}"><img id="sLogoPrev" alt="" ${s.logo ? `src="${esc(s.logo)}"` : "hidden"}><i id="sLogoNone">${esc(t("set.logoNone"))}</i></span><button type="button" id="sLogoBtn" class="sec">${esc(t("set.logoChoose"))}</button><button type="button" id="sLogoReset" class="sec">${esc(t("set.logoRemove"))}</button><input type="file" id="sLogoFile" accept="image/*" hidden></div>
  </section>
  <section data-pane="1" class="pane">
   ${chk("nAuto", s.num.autoYear, esc(t("set.autoYear")))}
   <div class="row"><div><label for="nYear">${esc(t("set.numYear"))}</label><input id="nYear" type="number" value="${s.num.year}"></div>
   <div><label for="nDigits">${esc(t("set.digits"))}</label><input id="nDigits" type="number" min="1" max="8" value="${s.num.digits}"></div></div>
   ${chk("nWithYear", s.num.withYear, esc(t("set.withYear")))}
   <div class="tbl-scroll"><table class="stbl"><thead><tr><th>${esc(t("set.form"))}</th><th>${esc(t("set.prefix"))}</th><th>${esc(t("set.startFrom"))}</th><th>${esc(t("set.nextNo"))}</th></tr></thead><tbody>
   ${ORDER.map(id => `<tr><td>${esc(formName(id))}</td><td><input class="nPre ltr" data-id="${id}" value="${esc(s.num.forms[id].prefix)}" aria-label="${esc(t("set.prefix"))}"></td><td><input class="nStart" data-id="${id}" type="number" min="1" value="${s.num.forms[id].start || 1}" aria-label="${esc(t("set.startFrom"))}"></td><td class="ltr nNext" data-id="${id}"></td></tr>`).join("")}
   </tbody></table></div>
   <p class="help">${esc(t("set.numHelp"))}</p>
  </section>
  <section data-pane="2" class="pane">
   <p class="help">${esc(t("set.formsHelp"))}</p>
   ${ORDER.map(id => { const def = FORMS[id].blocks.find(b => b.t === "sig"); return `<div class="fcard"><div class="fh">${chk("fOn_" + id, formOn(id), `<b>${esc(formName(id))}</b> <small>${esc(FORMS[id].code)}</small>`)}</div>
     ${def ? `<textarea class="fRoles" data-id="${id}" rows="3" aria-label="${esc(t("set.roles"))}" placeholder="${esc(def.roles.map(r => r.join(" | ")).join("\n"))}">${esc(s.forms[id].roles || "")}</textarea>` : `<small class="help">${esc(t("set.noRoles"))}</small>`}</div>`; }).join("")}
  </section>
  <section data-pane="3" class="pane">
   <h5>${esc(t("set.out.desk"))}</h5>
   ${desk ? "" : `<p class="help warn">${esc(t("set.out.noFolder"))}</p>`}
   ${rad("oDesk", "folder", s.out.desk, esc(t("set.out.folder")), esc(t("set.out.folderSub")))}
   ${rad("oDesk", "ask", s.out.desk, esc(t("set.out.ask")), esc(t("set.out.askSub")))}
   ${rad("oDesk", "download", s.out.desk, esc(t("set.out.download")))}
   <h5>${esc(t("set.out.mobile"))}</h5>
   ${rad("oMob", "share", s.out.mobile, esc(t("set.out.share")), esc(t("set.out.shareSub")))}
   ${rad("oMob", "download", s.out.mobile, esc(t("set.out.mdownload")), esc(t("set.out.mdownloadSub")))}
   <h5>${esc(t("set.out.auto"))}</h5>
   <div class="inl">${chk("aPdf", s.out.auto.includes("pdf"), "PDF")}${chk("aDocx", s.out.auto.includes("docx"), "Word")}${chk("aXlsx", s.out.auto.includes("xlsx"), "Excel")}</div>
   <h5>${esc(t("set.out.pdfq"))}</h5>
   <div class="inl">${rad("oPdfq", "normal", s.out.pdfq, esc(t("set.out.pdfNormal")))}${rad("oPdfq", "high", s.out.pdfq, esc(t("set.out.pdfHigh")))}</div>
  </section>
  <section data-pane="4" class="pane">
   ${chk("sSuggest", s.suggest, esc(t("set.suggest")))}
   ${chk("sSmart", s.smartFill, esc(t("set.smart")))}
   <div class="row"><div><label for="sBk">${esc(t("set.backupDays"))}</label><input id="sBk" type="number" min="1" value="${s.backupDays}"></div><div></div></div>
   <div class="stats">${ORDER.map(id => `<span><b>${records.filter(r => r.form === id).length}</b> ${esc(formName(id))}</span>`).join("")}</div>
   <div class="inl"><button type="button" class="sec" id="sDb">${esc(t("set.dbHealth"))}</button><button type="button" class="sec" id="sMigrate">${esc(t("set.migrate"))}</button></div>
   <div class="inl"><button type="button" class="sec" id="sExportSet">${esc(t("set.exportSet"))}</button><button type="button" class="sec" id="sImportSet">${esc(t("set.importSet"))}</button><button type="button" class="sec" id="sReset">${esc(t("set.reset"))}</button><input type="file" id="sSetFile" accept=".json" hidden></div>
   <div class="danger-zone"><b>${esc(t("set.danger"))}</b><p class="help">${esc(t("set.dangerHelp"))}</p><button type="button" class="sec danger-btn" id="sErase">${esc(t("set.erase"))}</button></div>
  </section>`;
}

function showSettings(tab = 0) {
  const box = $("#setBody"), dlg = $("#dlgSet"); box.innerHTML = settingsHTML(); dlg.showModal();
  const go = i => { box.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("on", +x.dataset.tab === i)); box.querySelectorAll(".pane").forEach(p => p.classList.toggle("on", +p.dataset.pane === i)); };
  go(tab);
  box.querySelector(".tabs").onclick = e => { const b = e.target.closest("button"); if (b) go(+b.dataset.tab); };

  const preview = () => {
    const tmp = { ...settings, num: { ...settings.num, year: +$("#nYear").value || new Date().getFullYear(), autoYear: $("#nAuto").checked, digits: +$("#nDigits").value || 4, withYear: $("#nWithYear").checked, forms: {} } };
    for (const id of ORDER) tmp.num.forms[id] = { prefix: box.querySelector(`.nPre[data-id="${id}"]`).value.trim() || FORMS[id].prefix, start: +box.querySelector(`.nStart[data-id="${id}"]`).value || 1 };
    box.querySelectorAll(".nNext").forEach(td => { td.textContent = nextNoFor(td.dataset.id, records, tmp); });
    $("#nYear").disabled = $("#nAuto").checked;
  };
  box.querySelector('[data-pane="1"]').addEventListener("input", preview); box.querySelector('[data-pane="1"]').addEventListener("change", preview); preview();

  // default project follows the project list
  $("#sProjects").oninput = () => {
    const list = $("#sProjects").value.split("\n").map(x => x.trim()).filter(Boolean), keep = $("#sProject").value;
    $("#sProject").innerHTML = list.map(p => `<option ${p === keep ? "selected" : ""}>${esc(p)}</option>`).join("") + `<option value="" ${!list.includes(keep) ? "selected" : ""}>${esc(t("set.none"))}</option>`;
  };

  let newLogo = null;
  const showLogo = src => { const im = $("#sLogoPrev"); im.hidden = !src; if (src) im.src = src; $("#sLogoNone").hidden = !!src; };
  showLogo(settings.logo);
  $("#sLogoBtn").onclick = () => $("#sLogoFile").click();
  $("#sLogoFile").onchange = async e => { const f = e.target.files[0]; if (!f) return; try { newLogo = await logoFromFile(f); showLogo(newLogo); } catch (err) { uiAlert(t("set.logoFail")); } };
  $("#sLogoReset").onclick = () => { newLogo = ""; showLogo(""); };

  $("#sDb").onclick = () => { dlg.close(); showDbHealth(); };
  $("#sMigrate").onclick = async () => { dlg.close(); await migrateLegacy(true); if (document.body.classList.contains("dashboard-mode")) showDashboard(); };
  $("#sExportSet").onclick = () => download(`sanad-settings_${today()}.json`, JSON.stringify({ app: "sanad-settings", settings }, null, 1), "application/json");
  $("#sImportSet").onclick = () => $("#sSetFile").click();
  $("#sSetFile").onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const j = JSON.parse(await f.text()); const src = settingsFromFile(j); if (!src) throw new Error("not a settings file"); settings = normalizeSettings({ ...src, firstRunDone: true }); const kept = saveSettings(); applySettings(); dlg.close(); if (kept) toast(t("set.imported")); }
    catch (err) { uiAlert(t("set.badFile")); }
  };
  $("#sReset").onclick = async () => { if (await uiConfirm(t("set.resetConfirm"), { danger: true, ok: t("set.reset") })) { const l = settings.lang; settings = defaultSettings(); settings.lang = l; settings.firstRunDone = true; const kept = saveSettings(); applySettings(); dlg.close(); if (kept) toast(t("set.resetDone")); } };
  $("#sErase").onclick = async () => { dlg.close(); await eraseAllData(); };

  $("#saveSet").onclick = () => {
    const s = settings, v = id => $("#" + id).value;
    s.lang = v("sLang") === "en" ? "en" : "ar"; s.wordsLang = v("sWords");
    s.company = v("sCompany").trim();
    s.projects = [...new Set(v("sProjects").split("\n").map(x => x.trim()).filter(Boolean))];
    s.project = v("sProject"); if (s.project && !s.projects.includes(s.project)) s.project = s.projects[0] || "";
    s.user = v("sUser").trim(); s.footer = v("sFooter").trim(); s.vat = clamp(num(v("sVat")), 0, 100);
    if (newLogo !== null) s.logo = newLogo;
    s.num.autoYear = $("#nAuto").checked; s.num.year = parseInt(v("nYear")) || new Date().getFullYear(); s.num.digits = clamp(parseInt(v("nDigits")) || 4, 1, 8); s.num.withYear = $("#nWithYear").checked;
    box.querySelectorAll(".nPre").forEach(i => { s.num.forms[i.dataset.id].prefix = (i.value.trim() || FORMS[i.dataset.id].prefix).replace(/[\\/:*?"<>|\s]/g, ""); });
    box.querySelectorAll(".nStart").forEach(i => { s.num.forms[i.dataset.id].start = Math.max(1, parseInt(i.value) || 1); });
    for (const id of ORDER) { s.forms[id].on = $("#fOn_" + id).checked; const ta = box.querySelector(`.fRoles[data-id="${id}"]`); if (ta) s.forms[id].roles = ta.value.trim(); }
    if (!ORDER.some(formOn)) s.forms.MR.on = true;
    s.out.desk = box.querySelector('[name="oDesk"]:checked').value; s.out.mobile = box.querySelector('[name="oMob"]:checked').value; s.out.pdfq = box.querySelector('[name="oPdfq"]:checked').value;
    s.out.auto = [["aPdf", "pdf"], ["aDocx", "docx"], ["aXlsx", "xlsx"]].filter(x => $("#" + x[0]).checked).map(x => x[1]);
    s.suggest = $("#sSuggest").checked; s.smartFill = $("#sSmart").checked; s.backupDays = Math.max(1, parseInt(v("sBk")) || 7);
    s.firstRunDone = true;
    const kept = saveSettings(); applySettings(); dlg.close(); if (kept) toast(t("set.saved"));
  };
}

/** Re-apply settings everywhere (language, brand, navigation, open document, dashboard). */
function applySettings() {
  if (settings.lang && settings.lang !== LANG) setLang(settings.lang);
  renderNav(); renderBrand(); showBackupState();
  const dash = document.body.classList.contains("dashboard-mode");
  if (dash) { showDashboard(); return; }
  if (cur) {
    if (!formOn(cur.form)) { openForm(ORDER.find(formOn)); return; }
    const was = dirty; layoutForm(true).then(() => { calc(); updateTitle(); setDirty(was); fit(); });
  }
}
function renderNav() {
  const nav = $(".nav"); if (!nav) return;
  nav.innerHTML = ORDER.filter(formOn).map(k => `<button type="button" data-form="${k}" class="${cur && cur.form === k && !document.body.classList.contains("dashboard-mode") ? "act" : ""}"><b>${esc(formName(k))}</b><i>${esc(FORMS[k].code)}</i></button>`).join("");
}
function renderBrand() {
  const n = $("#brandName"), s = $("#brandSub"); if (!n) return;
  n.textContent = t("app.name"); s.textContent = settings.company || t("app.tagline");
  document.title = t("app.title");
}

/* ---------------------------------------------------------------------------
 * First-run setup (language, company, name, first project) — everything optional
 * ------------------------------------------------------------------------- */
function showSetup() {
  return new Promise(resolve => {
    const dlg = $("#dlgSetup"); let lang = LANG;
    const paintLang = () => { $("#wLangAr").classList.toggle("on", lang === "ar"); $("#wLangEn").classList.toggle("on", lang === "en"); $("#wLangAr").setAttribute("aria-pressed", lang === "ar"); $("#wLangEn").setAttribute("aria-pressed", lang === "en"); };
    ["wCompany", "wUser", "wProject"].forEach(id => { $("#" + id).value = ""; });
    $("#wVat").value = settings.vat; paintLang();
    const pickLang = l => { lang = l; setLang(l); renderBrand(); paintLang(); };
    $("#wLangAr").onclick = () => pickLang("ar"); $("#wLangEn").onclick = () => pickLang("en");
    const finish = apply => {
      settings.lang = lang; settings.firstRunDone = true;
      if (apply) {
        settings.company = $("#wCompany").value.trim(); settings.user = $("#wUser").value.trim();
        const p = $("#wProject").value.trim(); if (p) { settings.projects = [p]; settings.project = p; }
        settings.vat = clamp(num($("#wVat").value), 0, 100);
      }
      saveSettings(); dlg.close(); applySettings(); resolve();
    };
    $("#wStart").onclick = () => finish(true); $("#wSkip").onclick = () => finish(false);
    dlg.oncancel = e => { e.preventDefault(); };
    dlg.showModal(); $("#wCompany").focus();
  });
}

/* ---------------------------------------------------------------------------
 * Database health (integrity audit, repair, storage, activity log)
 * ------------------------------------------------------------------------- */
const fmtBytes = n => n >= 1073741824 ? (n / 1073741824).toFixed(2) + " GB" : n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
let _dbRep = null;
async function showDbHealth() {
  const dlg = $("#dlgDb"), body = $("#dbBody");
  body.innerHTML = `<p class="help">${esc(t("db.checking"))}</p>`; if (!dlg.open) dlg.showModal();
  if (!dbReady) { body.innerHTML = `<p class="help warn">${esc(t("db.unavailable"))}</p>`; return; }
  try {
    const [rep, est, log] = await Promise.all([DB.verify(), DB.estimate(), DB.auditLog(40)]);
    let persisted = false; try { persisted = !!(navigator.storage && navigator.storage.persisted && await navigator.storage.persisted()); } catch (e) { /* unsupported */ }
    _dbRep = rep;
    const issues = [];
    if (rep.invalid.length) issues.push(t("db.issue.invalid", { n: rep.invalid.length }));
    if (rep.missingPhotos.length) issues.push(t("db.issue.missing", { n: rep.missingPhotos.length }));
    if (rep.orphanPhotos.length) issues.push(t("db.issue.orphan", { n: rep.orphanPhotos.length }));
    if (rep.numberClashes.length) issues.push(t("db.issue.clash", { n: rep.numberClashes.length }));
    const actionLabel = a => t("db.act." + a) === "db.act." + a ? a : t("db.act." + a);
    body.innerHTML = `<div class="dbstat ${rep.ok ? "good" : "bad"}"><b>${esc(rep.ok ? t("db.ok") : t("db.issues"))}</b>${issues.length ? `<ul>${issues.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<small>${esc(t("db.okSub"))}</small>`}</div>
    <div class="stats"><span><b>${rep.records}</b> ${esc(t("db.records"))}</span><span><b>${rep.photos}</b> ${esc(t("db.photos"))}</span><span><b>${rep.trash}</b> ${esc(t("db.trash"))}</span><span><b>${fmtBytes(rep.bytes || 0)}</b> ${esc(t("db.photoBytes"))}</span>${est.quota ? `<span><b>${fmtBytes(est.usage)}</b> / ${fmtBytes(est.quota)}</span>` : ""}</div>
    <p class="help">${esc(persisted ? t("db.persisted") : t("db.notPersisted"))}</p>
    <div class="inl"><button type="button" class="sec" data-dbact="verify">${esc(t("db.verify"))}</button>
     <button type="button" class="sec" data-dbact="repair" ${rep.ok ? "disabled" : ""}>${esc(t("db.repair"))}</button>
     <button type="button" class="sec" data-dbact="purge" ${rep.trash ? "" : "disabled"}>${esc(t("db.purge"))}</button>
     ${persisted ? "" : `<button type="button" class="sec" data-dbact="persist">${esc(t("db.persist"))}</button>`}
     <button type="button" class="sec" data-dbact="backup">${esc(t("db.backup"))}</button><button type="button" class="sec" data-dbact="sql">${esc(t("db.sql"))}</button></div>
    <h5>${esc(t("db.log"))}</h5><div class="tbl-scroll log"><table class="stbl"><tbody>${log.length ? log.map(e => `<tr><td class="ltr small">${esc(fmtStamp(e.ts))}</td><td>${esc(actionLabel(e.action))}</td><td>${esc(e.form ? (FORMS[e.form] ? FORMS[e.form].code : e.form) : "")}</td><td class="ltr">${esc(e.no || "")}</td></tr>`).join("") : `<tr><td class="empty">${esc(t("db.logEmpty"))}</td></tr>`}</tbody></table></div>`;
  } catch (e) { console.error(e); body.innerHTML = `<p class="help warn">${esc(t("db.checkFail", { msg: e.message || String(e) }))}</p>`; }
}
async function dbAction(a) {
  try {
    if (a === "verify") return showDbHealth();
    if (a === "repair") { if (!_dbRep) return; const r = await DB.repair(_dbRep); await reloadCache(); toast(t("db.repaired", r)); return showDbHealth(); }
    if (a === "purge") { if (await uiConfirm(t("rec.emptyTrashConfirm", { n: trashed.length }), { danger: true, ok: t("rec.emptyTrash") })) { await DB.purgeTrash(null); await reloadCache(); } return showDbHealth(); }
    if (a === "persist") { const ok = await DB.persist(); toast(ok ? t("db.persistOk") : t("db.persistNo")); return showDbHealth(); }
    if (a === "backup") return backup();
    if (a === "sql") return exportSQL();
  } catch (e) { console.error(e); uiAlert(t("db.checkFail", { msg: e.message || String(e) })); }
}

/** Erase every document, photo and log. Settings stay. Two separate confirmations. */
async function eraseAllData() {
  if (!dbReady) return uiAlert(t("db.unavailable"));
  if (!(await uiConfirm(t("erase.ask1", { n: records.length }), { danger: true, ok: t("erase.continue") }))) return;
  if (!(await uiConfirm(t("erase.ask2"), { danger: true, ok: t("erase.confirm") }))) return;
  try {
    if (cur) { dirty = false; cur = null; }
    await DB.wipe(); LS.del(KEY_BK); await reloadCache(); showBackupState(); showDashboard(); toast(t("erase.done"));
  } catch (e) { console.error(e); uiAlert(t("db.checkFail", { msg: e.message || String(e) })); }
}

/* ---------------------------------------------------------------------------
 * Several tabs / windows on the same database stay in step
 * ------------------------------------------------------------------------- */
const TAB_ID = uid("t");
function initTabSync() {
  if (typeof BroadcastChannel === "undefined") return;
  const bc = new BroadcastChannel("sanad_db");
  DB.hooks.onWrite = stores => { if (stores.includes("records") || stores.includes("trash")) bc.postMessage({ from: TAB_ID }); };
  bc.onmessage = e => {
    if (!e.data || e.data.from === TAB_ID) return;
    reloadCache().then(() => { if (document.body.classList.contains("dashboard-mode") && !$("#dashboard").hidden) showDashboard(); }).catch(() => { /* next write will refresh */ });
  };
}
