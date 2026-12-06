/* ============================================================================
 * Settings model, numbering and signature roles (pure logic — no DOM).
 * The settings UI lives in 11-app-settings.js.
 * ========================================================================== */
const KEY_SET = "fs_settings_v1";      // kept so existing installs keep their settings
const KEY_REC_LEGACY = "fs_records_v1"; // legacy localStorage records (migrated to IndexedDB)
const KEY_BK = "fs_lastbackup_v1";

/** Factory defaults: a clean, company-neutral first run. */
function defaultSettings() {
  const nf = {}, ff = {};
  for (const id of ORDER) { nf[id] = { prefix: FORMS[id].prefix, start: 1 }; ff[id] = { on: true, roles: "" }; }
  return {
    lang: "",                 // "" = not chosen yet → detected from the browser
    company: "", footer: "", user: "",
    projects: [], project: "",
    vat: 15, logo: "", wordsLang: "ar",
    num: { year: new Date().getFullYear(), autoYear: true, digits: 4, withYear: true, forms: nf },
    forms: ff,
    out: { desk: "folder", mobile: "share", auto: [], pdfq: "high" },
    suggest: true, smartFill: true, backupDays: 7,
    firstRunDone: false
  };
}

const isPlainObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
/** A logo may only be an embedded image — never a web address, which would make the offline app call out to the internet. */
const LOGO_RE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;

/**
 * Rebuild the settings key by key from what the application understands, keeping a value only when it has the right
 * type and range. A settings file that was edited by hand — or one that is hostile — can therefore never leave the app
 * in a state where it fails to start (`{"forms":null}`, `{"num":{"forms":5}}`, a number where text belongs…).
 * Unknown keys are dropped.
 */
function conformSettings(src) {
  const d = defaultSettings(), s = isPlainObj(src) ? src : {};
  const str = (v, def, max = 4000) => (typeof v === "string" ? v.slice(0, max) : def);
  const bool = (v, def) => (typeof v === "boolean" ? v : def);
  const pick = (v, list, def) => (list.includes(v) ? v : def);
  const whole = (v, def, lo, hi) => ((typeof v === "number" || (typeof v === "string" && v.trim() !== "")) && Number.isFinite(+v) ? clamp(Math.trunc(+v), lo, hi) : def);
  const n = isPlainObj(s.num) ? s.num : {}, o = isPlainObj(s.out) ? s.out : {};
  const nForms = isPlainObj(n.forms) ? n.forms : {}, sForms = isPlainObj(s.forms) ? s.forms : {};
  const m = {
    lang: pick(s.lang, ["ar", "en", ""], d.lang),
    company: str(s.company, d.company, 300), footer: str(s.footer, d.footer, 500), user: str(s.user, d.user, 200),
    projects: Array.isArray(s.projects) ? [...new Set(s.projects.filter(x => typeof x === "string").map(x => x.trim().slice(0, 200)).filter(Boolean))].slice(0, 500) : [],
    project: str(s.project, d.project, 200),
    vat: (typeof s.vat === "number" || (typeof s.vat === "string" && s.vat.trim() !== "")) && Number.isFinite(+s.vat) ? clamp(+s.vat, 0, 100) : d.vat,
    logo: typeof s.logo === "string" && s.logo.length <= 6e6 && LOGO_RE.test(s.logo) ? s.logo : "",
    wordsLang: pick(s.wordsLang, ["ar", "en", "both"], d.wordsLang),
    num: { year: whole(n.year, d.num.year, 1900, 2200), autoYear: bool(n.autoYear, d.num.autoYear), digits: clamp(parseInt(n.digits) || 4, 1, 8), withYear: bool(n.withYear, d.num.withYear), forms: {} },
    forms: {},
    out: {
      desk: pick(o.desk, ["folder", "ask", "download"], d.out.desk), mobile: pick(o.mobile, ["share", "download"], d.out.mobile),
      auto: Array.isArray(o.auto) ? o.auto.filter(x => typeof x === "string").map(x => x.slice(0, 20)).slice(0, 6) : [], pdfq: str(o.pdfq, d.out.pdfq, 20)
    },
    suggest: bool(s.suggest, d.suggest), smartFill: bool(s.smartFill, d.smartFill),
    backupDays: whole(s.backupDays, d.backupDays, 0, 3650), firstRunDone: bool(s.firstRunDone, d.firstRunDone)
  };
  for (const id of ORDER) {
    const nf = isPlainObj(nForms[id]) ? nForms[id] : {}, ff = isPlainObj(sForms[id]) ? sForms[id] : {};
    const prefix = typeof nf.prefix === "string" ? nf.prefix.replace(/[\\/:*?"<>|\s]/g, "").slice(0, 12) : "";
    m.num.forms[id] = { prefix: prefix || d.num.forms[id].prefix, start: whole(nf.start, 1, 1, 999999) };
    m.forms[id] = { on: bool(ff.on, true), roles: str(ff.roles, "", 1000) };
  }
  return m;
}

/** Bring an older / partial settings object up to the current shape (and make sure it is safe to use). */
function normalizeSettings(s) {
  s = isPlainObj(s) ? { ...s } : {};
  if (s.year && !s.num) { s.num = { year: s.year }; delete s.year; }        // v0 → v1
  if (typeof s.project === "string" && !s.projects) s.projects = s.project.trim() ? [s.project.trim()] : [];
  return conformSettings(s);
}

const SETTINGS_KEYS = ["lang", "company", "footer", "user", "projects", "project", "vat", "logo", "wordsLang", "num", "forms", "out", "suggest", "smartFill", "backupDays"];
/** The settings object inside an imported file, or null when the file is not a settings file at all (a document, a backup, `{}`, `[]`, text…) — importing such a file must never silently reset the company's settings. */
function settingsFromFile(j) {
  if (!isPlainObj(j)) return null;
  if (j.app === "sanad-settings") return isPlainObj(j.settings) ? j.settings : null;
  const src = isPlainObj(j.settings) ? j.settings : j;
  if (Object.hasOwn(src, "form") || Object.hasOwn(src, "records")) return null;                 // a saved document or a backup
  return SETTINGS_KEYS.some(k => Object.hasOwn(src, k)) ? src : null;
}

let settings = defaultSettings();
function loadSettings() { return normalizeSettings(LS.get(KEY_SET, {})); }
function saveSettings() {
  const ok = LS.set(KEY_SET, settings);
  if (!ok && typeof toast === "function") toast(t("msg.settingsSaveFail"));
  return ok;
}
const logoSrc = () => settings.logo || "";
const formOn = id => settings.forms[id] ? settings.forms[id].on !== false : true;

/* ---------- document numbering ---------- */
const numYear = (s = settings) => s.num.autoYear ? new Date().getFullYear() : s.num.year;
function numPrefix(id, s = settings) {
  const n = s.num, f = n.forms[id] || { prefix: FORMS[id].prefix };
  return f.prefix + "-" + (n.withYear ? numYear(s) + "-" : "");
}
const fmtNo = (id, k, s = settings) => numPrefix(id, s) + String(k).padStart(s.num.digits || 1, "0");
/** Next free number = highest saved number + 1 (never below "start from"). */
function nextNoFor(id, recs, s = settings) {
  const pre = numPrefix(id, s), st = (s.num.forms[id] || {}).start || 1;
  let mx = st - 1;
  for (const r of recs) if (r.form === id && String(r.no || "").startsWith(pre)) mx = Math.max(mx, parseInt(r.no.slice(pre.length)) || 0);
  return fmtNo(id, mx + 1, s);
}

/** Signature roles: user override ("Arabic | English" per line, 2–6) or the form default. */
function rolesFor(id, def, s = settings) {
  const txt = ((s.forms[id] && s.forms[id].roles) || "").trim(); if (!txt) return def;
  const r = txt.split(/\n+/).map(l => l.split("|").map(x => x.trim())).filter(x => x[0]).map(x => [x[0], x[1] || ""]);
  return r.length >= 2 ? r.slice(0, 6) : def;
}
