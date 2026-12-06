/* ============================================================================
 * Suggestions while typing + smart fill (supplier → contact, beneficiary → bank/IBAN)
 * Values come from previously saved documents (in-memory cache of the database).
 * ========================================================================== */
const SUG_KEYS = /^(project|location|supplier|contact|delloc|requester|beneficiary|bank|giver|taker|giverpos|takerpos|truck|approved|attendees|submitted|items\.\d+\.(item|unit|spec|desc)|acts\.\d+\.(resp|appr)|signers\.\d+\.(name|pos)|findings\.\d+\.(area|owner)|sig\.\d+\.name)$/;
const baseKey = k => k.replace(/\.\d+\./, ".*.");
let sugEl = null, sugFor = null, sugIdx = -1;

function sugValues(k) {
  const bk = baseKey(k), seen = new Map();
  const add = v => { v = String(v || "").trim(); if (v && v.length < 120 && !v.includes("\n")) seen.set(v, (seen.get(v) || 0) + 1); };
  if (k === "project") settings.projects.forEach(p => seen.set(p, 1000));
  for (const r of records) for (const [kk, v] of Object.entries(r.data)) if (typeof v === "string" && (kk === k || baseKey(kk) === bk)) add(v);
  return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
}
function sugClose() { if (sugEl) sugEl.remove(); sugEl = null; sugFor = null; sugIdx = -1; }
function sugShow(el) {
  if (!settings.suggest || !cur) return sugClose();
  const k = el.dataset.k; if (!SUG_KEYS.test(k)) return sugClose();
  const q = el.textContent.trim().toLowerCase();
  const list = sugValues(k).filter(v => v.toLowerCase() !== q && (!q || v.toLowerCase().includes(q))).slice(0, 8);
  if (!list.length) return sugClose();
  if (!sugEl) {
    sugEl = document.createElement("div"); sugEl.className = "sug"; sugEl.setAttribute("role", "listbox"); document.body.appendChild(sugEl);
    sugEl.addEventListener("mousedown", e => { const it = e.target.closest("[data-v]"); if (it) { e.preventDefault(); sugPick(it.dataset.v); } });
  }
  sugFor = el; sugIdx = -1;
  sugEl.innerHTML = list.map(v => `<div role="option" data-v="${esc(v)}">${esc(v)}</div>`).join("");
  sugPlace();
}
function sugPlace() {
  if (!sugFor || !sugEl) return;
  const r = sugFor.getBoundingClientRect(), vw = document.documentElement.clientWidth;
  sugEl.style.top = (r.bottom + 2) + "px";
  sugEl.style.minWidth = Math.max(160, r.width) + "px"; sugEl.style.maxWidth = (vw - 8) + "px";
  const w = sugEl.offsetWidth; let left = isRTL() ? r.right - w : r.left;
  sugEl.style.left = clamp(left, 4, Math.max(4, vw - w - 4)) + "px";
}
function sugPick(v) {
  const el = sugFor; if (!el) return;
  el.textContent = v; cur.data[el.dataset.k] = v; sugClose(); smartFill(el.dataset.k, v); calc(); setDirty(true);
}
function smartFill(k, v) {
  if (!settings.smartFill) return;
  const map = { supplier: ["contact"], beneficiary: ["bank", "iban"] }; const keys = map[k]; if (!keys) return;
  const src = [...records].sort((a, b) => (b.updated || "").localeCompare(a.updated || "")).find(r => r.data[k] === v || (k === "beneficiary" && r.data.supplier === v));
  if (!src) return; let n = 0;
  for (const kk of keys) if (src.data[kk] && (!cur.data[kk] || cur.data[kk] === "SA")) { cur.data[kk] = src.data[kk]; n++; }
  if (n) { paint(); toast(t("sug.filled")); }
}
document.addEventListener("focusin", e => { if (e.target.dataset && e.target.dataset.k && e.target.closest("#pages")) sugShow(e.target); else if (!e.target.closest(".sug")) sugClose(); });
document.addEventListener("input", e => { if (e.target === sugFor || (e.target.dataset && e.target.dataset.k && e.target.closest("#pages"))) sugShow(e.target); });
document.addEventListener("focusout", e => {
  if (e.target === sugFor) {
    setTimeout(() => { if (document.activeElement !== sugFor) sugClose(); }, 150);
    if (e.target.dataset.k) smartFill(e.target.dataset.k, e.target.textContent.trim());
  }
});
document.addEventListener("keydown", e => {
  if (!sugEl || e.target !== sugFor) return; const items = [...sugEl.children];
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sugIdx = (sugIdx + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; items.forEach((x, i) => x.classList.toggle("on", i === sugIdx)); }
  else if (e.key === "Enter" && sugIdx >= 0) { e.preventDefault(); e.stopPropagation(); sugPick(items[sugIdx].dataset.v); }
  else if (e.key === "Escape") sugClose();
}, true);
document.addEventListener("scroll", sugPlace, true);
window.addEventListener("resize", sugPlace);
