/* ============================================================================
 * Interface language (Arabic / English)
 * Dictionaries are injected by the build as `I18N_DATA`; keys must exist in
 * BOTH languages (enforced by tests/unit/i18n.test.mjs).
 * Printed documents stay bilingual by design — only the application chrome
 * (menus, dialogs, messages, manual) follows the interface language.
 * ========================================================================== */
const I18N = (typeof I18N_DATA !== "undefined") ? I18N_DATA : { ar: {}, en: {} };
let LANG = "ar";

/** Translate a key; `{name}` placeholders are replaced from `vars`. */
function t(key, vars) {
  let s = (I18N[LANG] || {})[key];
  if (s == null) s = I18N.en[key] ?? I18N.ar[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
  return s;
}
const isRTL = () => LANG === "ar";
/** Pick the Arabic or English variant of a bilingual pair according to the UI language. */
const pick = (ar, en) => (LANG === "en" ? en : ar);

/** Apply the dictionary to every element carrying a data-i18n* attribute. */
function applyI18n(root = document) {
  root.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll("[data-i18n-title]").forEach(el => { el.title = t(el.dataset.i18nTitle); });
  root.querySelectorAll("[data-i18n-aria]").forEach(el => el.setAttribute("aria-label", t(el.dataset.i18nAria)));
  root.querySelectorAll("[data-i18n-ph]").forEach(el => el.setAttribute("placeholder", t(el.dataset.i18nPh)));
  root.querySelectorAll("[data-i18n-html]").forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
}

/** Switch the interface language and re-apply direction + static texts. */
function setLang(l) {
  LANG = l === "en" ? "en" : "ar";
  const h = document.documentElement;
  h.lang = LANG; h.dir = LANG === "ar" ? "rtl" : "ltr";
  document.title = t("app.title");
  applyI18n();
}

/** First-run language guess from the browser. */
function detectLang() {
  const n = (typeof navigator !== "undefined" && (navigator.language || (navigator.languages || [])[0])) || "ar";
  return /^ar/i.test(n) ? "ar" : "en";
}

/** Local, language-aware date-time for lists (always Latin digits). */
function fmtStamp(iso) { return (iso || "").slice(0, 16).replace("T", " "); }
