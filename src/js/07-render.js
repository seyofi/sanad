/* ============================================================================
 * Form renderer
 *  • classic forms  → one fixed A4 sheet (unchanged layout)
 *  • paginate forms → content flows onto as many A4 sheets as needed:
 *      build units → measure them off-screen → paginate() → render sheets →
 *      verify nothing overflows (self-correcting) → repeat when content changes
 * Depends on the globals `cur` (open document) and `settings`.
 * ========================================================================== */

/* ---------- small builders ---------- */
const lab = (ar, en, extra = "") => `<td class="lab" ${extra}><div class="lw"><b>${esc(ar)}</b><i>${esc(en)}</i></div></td>`;
const optHtml = (k, v, ar, en, multi) => `<span class="opt" role="checkbox" aria-checked="false" tabindex="0" data-ok="${esc(k)}" data-ov="${esc(v)}" ${multi ? 'data-multi="1"' : ""}><s class="box"></s><b>${esc(ar)}</b><i>${esc(en)}</i></span>`;
/** Multi-line fields of paginated forms are plain-text editors (their text is split across sheets by the layout engine). */
const plainMl = () => !!(cur && FORMS[cur.form] && FORMS[cur.form].paginate);
const edHtml = (k, cls = "", ph = "", ml = false) => `<div class="f ${cls}${ml ? " ml" : ""}" contenteditable="${ml && plainMl() ? "plaintext-only" : "true"}" spellcheck="false" role="textbox"${ml ? ' aria-multiline="true"' : ""} tabindex="0" aria-label="${esc(ph || k)}" data-k="${esc(k)}" ${ml ? 'data-ml="1"' : ""} ${ph ? `data-ph="${esc(ph)}"` : ""}></div>`;

function fieldValueHtml(f) {
  if (f.opts) {
    let h = f.opts.map(o => optHtml(f.k, o[0], o[1], o[2])).join("");
    if (f.extra) h += `<span class="sep"></span><span class="olab"><b>${esc(f.extra.ar)}</b><i>${esc(f.extra.en)}</i></span>` + f.extra.opts.map(o => optHtml(f.extra.k, o[0], o[1], o[2])).join("");
    return `<div class="opts">${h}</div>`;
  }
  if (f.period) return `<div class="opts period"><b>من / From:</b>${edHtml("pfrom", "inl ltr")}<b>إلى / To:</b>${edHtml("pto", "inl ltr")}${optHtml("popen", "1", "حتى انتهاء الحاجة", "Until no longer needed")}</div>`;
  if (f.iban) return edHtml("iban", "ltr iban-input", "SA + 22 digits");
  if (f.calc) return `<div class="f calc ltr" data-k="${esc(f.k)}"></div>`;
  return edHtml(f.k, (f.ltr ? "ltr " : "") + (f.center ? "center " : ""), f.ref ? numPrefix(f.ref) : "", !!f.ml);
}

const GRID_OPEN = `<table class="grid"><colgroup><col style="width:21.5%"><col style="width:28.5%"><col style="width:21.5%"><col style="width:28.5%"></colgroup>`;
function fieldRowHtml(row) {
  const hh = row[0].h || 9.2; let h = `<tr style="height:${hh}mm">`;
  if (row.length === 1) { const f = row[0]; h += lab(f.ar, f.en) + `<td class="val" colspan="3">${fieldValueHtml(f)}</td>`; }
  else for (const f of row) h += lab(f.ar, f.en) + `<td class="val">${fieldValueHtml(f)}</td>`;
  return h + "</tr>";
}

function tableGeom(b) { const tot = 100 - b.cols.reduce((a, c) => a + c.w, 0); return { tot }; }
function tableOpenHtml(b) { const { tot } = tableGeom(b); return `<table class="items"><colgroup><col style="width:${tot}%">${b.cols.map(c => `<col style="width:${c.w}%">`).join("")}</colgroup>`; }
function tableHeadHtml(b) { return `<tr class="hd"><th><b>م</b><i>#</i></th>${b.cols.map(c => `<th><b>${esc(c.ar)}</b><i>${esc(c.en)}</i></th>`).join("")}</tr>`; }
function tableRowHtml(b, r) {
  let h = `<tr style="height:${b.h}mm"><td class="no">${r + 1}</td>`;
  for (const c of b.cols) {
    const k = `${b.k}.${r}.${c.k}`;
    if (c.fixedcol) { const fx = b.fixed[r]; h += `<td class="fixed"><b>${esc(fx[0])}</b><i>${esc(fx[1])}</i></td>`; }
    else if (c.opts) h += `<td><div class="opts c">${c.opts.map(o => optHtml(k, o[0], o[1], o[2], c.multi)).join("")}</div></td>`;
    else if (c.calc) h += `<td><div class="f calc ltr center" data-k="${esc(k)}"></div></td>`;
    else h += `<td>${edHtml(k, c.num ? "ltr center" : "", "", !!b.grow)}</td>`;
  }
  return h + "</tr>";
}
function tableTotalHtml(b) {
  return `<tr class="tot" style="height:${b.h}mm"><td colspan="${b.cols.length}" class="lab tl"><b>${esc(b.total.ar)}</b><i>${esc(b.total.en)}</i></td><td><div class="f calc ltr center" data-k="${esc(b.total.k)}"></div></td></tr>`;
}
function sigHtml(b, roles) {
  const n = roles.length;
  let h = `<table class="items sig"><colgroup><col style="width:15%">${roles.map(() => `<col style="width:${(85 / n).toFixed(2)}%">`).join("")}</colgroup>`;
  h += `<tr class="hd"><th></th>${roles.map(r => `<th><b>${esc(r[0])}</b><i>${esc(r[1])}</i></th>`).join("")}</tr>`;
  const L = SIG_ROWS;
  for (const rk of b.rows) { const l = L[rk]; h += `<tr style="height:${l[2]}mm">${lab(l[0], l[1])}${roles.map((_, i) => `<td>${rk === "sign" ? "" : edHtml(`sig.${i}.${rk}`, "center")}</td>`).join("")}</tr>`; }
  return h + "</table>";
}
const SIG_ROWS = { name: ["الاسم", "Name", 9.5], sign: ["التوقيع", "Signature", 14], date: ["التاريخ", "Date", 9] };
const barHtml = b => `<div class="bar"><b>${esc(b.ar)}</b><i>/ ${esc(b.en)}</i></div>`;

/* ---------- photos ---------- */
function photoCardHtml(p, i, n) {
  const first = i === 0, last = i === n - 1;
  return `<figure class="photo-card" data-photo="${esc(p.id)}"><img src="${esc(p.url)}" alt="${esc(t("photo.alt", { n: i + 1 }))}" draggable="false">`
    + `<span class="photo-tools"><button type="button" data-photo-act="earlier" ${first ? "disabled" : ""} aria-label="${esc(t("photo.earlier"))}" title="${esc(t("photo.earlier"))}">›</button>`
    + `<button type="button" data-photo-act="later" ${last ? "disabled" : ""} aria-label="${esc(t("photo.later"))}" title="${esc(t("photo.later"))}">‹</button>`
    + `<button type="button" class="rm" data-photo-act="remove" aria-label="${esc(t("photo.remove"))}" title="${esc(t("photo.remove"))}">×</button></span>`
    + `<figcaption><b class="pn">${i + 1}</b>${edHtml("pcap." + p.id, "cap", t("photo.captionPh"))}</figcaption></figure>`;
}
const PHOTOS_PER_ROW = 3;
function photoRowHtml(list, from, n, measure) {
  const cards = [];
  for (let i = from; i < Math.min(list.length, from + PHOTOS_PER_ROW); i++) {
    cards.push(measure ? `<figure class="photo-card"><div class="img-ph"></div><figcaption><b class="pn">${i + 1}</b>${edHtml("pcap." + list[i].id, "cap", "")}</figcaption></figure>` : photoCardHtml(list[i], i, n));
  }
  return `<div class="photo-row">${cards.join("")}</div>`;
}

/* ---------- units: the smallest pieces that cannot be split across sheets ---------- */
function buildUnits(id, measure) {
  const F = FORMS[id], d = cur.data, photos = cur.photos || [], U = [], groups = {};
  F.blocks.forEach((b, bi) => {
    if (b.t === "fields") b.rows.forEach((row, ri) => U.push({ key: `f${bi}.${ri}`, html: GRID_OPEN + fieldRowHtml(row) + "</table>", ml: F.paginate && row.length === 1 && row[0].ml ? row[0] : undefined }));
    else if (b.t === "bar") U.push({ key: `b${bi}`, html: barHtml(b), keepNext: true });
    else if (b.t === "table") {
      const g = `t${bi}`; groups[g] = { open: tableOpenHtml(b), head: tableHeadHtml(b), close: "</table>" };
      const n = rowsFor(b, d);
      for (let r = 0; r < n; r++) U.push({ key: `${g}.${r}`, group: g, html: tableRowHtml(b, r) });
      if (b.total) U.push({ key: `${g}.tot`, group: g, html: tableTotalHtml(b) });
    } else if (b.t === "photos") {
      if (photos.length) {
        U.push({ key: `b${bi}`, html: barHtml(b.bar), keepNext: true });
        for (let i = 0; i < photos.length; i += PHOTOS_PER_ROW) U.push({ key: `p${bi}.${photos.slice(i, i + PHOTOS_PER_ROW).map(p => p.id).join("+")}`, html: photoRowHtml(photos, i, photos.length, measure) });
      }
    } else if (b.t === "sig") U.push({ key: `s${bi}`, html: sigHtml(b, rolesFor(id, b.roles)) });
    else if (b.t === "gap") U.push({ key: `g${bi}`, html: `<div style="height:${b.h}mm"></div>` });
    else if (b.t === "note") U.push({ key: `n${bi}`, html: `<div class="note"><span>${esc(b.ar)}</span> <i>${esc(b.en)}</i></div>` });
    else if (b.t === "statement") U.push({ key: `st${bi}`, html: `<div class="stmt"><div><b>${esc(b.ar[0])}</b>${esc(b.ar[1])}</div><div class="en"><b>${esc(b.en[0])}</b>${esc(b.en[1])}</div></div>` });
  });
  return { units: U, groups };
}

/** HTML for a list of unit indices; consecutive units of one group share one table (with its header). */
function bodyHtml(units, groups, idxs) {
  let h = "", open = null;
  for (const i of idxs) {
    const u = units[i];
    if (open && open !== u.group) { h += groups[open].close; open = null; }
    if (u.group && open !== u.group) { open = u.group; const g = groups[open]; h += (typeof g.open === "function" ? g.open(u) : g.open) + g.head; }
    else if (u.group && u.sepBefore !== undefined) h += u.sepBefore;     // inside a flowing text: the separator that was between the pieces
    h += u.html;
  }
  if (open) h += groups[open].close;
  return h;
}

/* ---------- sheet chrome ---------- */
function logoHtml(cls) {
  const src = logoSrc();
  return src ? `<img class="${cls}" src="${esc(src)}" alt="">`
    : `<button type="button" class="logo-slot ${cls}" data-act="logo" title="${esc(t("logo.add"))}"><span>${esc(t("logo.slot"))}</span></button>`;
}
function headerHtml(id, first) {
  const F = FORMS[id];
  if (first) return `<header class="hdr"><div class="hl">${logoHtml("")}</div><div class="hc"><h1>${esc(F.ar)}</h1><h2>${esc(F.en)}</h2></div><div class="hr"></div></header><div class="rule"></div>`;
  return `<header class="hdr2"><div class="h2l">${logoHtml("sm")}</div><div class="h2c"><b>${esc(F.ar)}</b><i>${esc(F.en)}</i></div><div class="h2r"><span class="lbl">${esc(F.ar)} <i>${esc(F.en.replace(/\s*\(.*\)/, ""))}</i></span><b class="ltr" data-bind="no"></b></div></header><div class="rule thin"></div>`;
}
function footerHtml(pageNo, total) {
  const pg = total ? `<div class="pgno"><span>صفحة ${pageNo} من ${total}</span> <span class="ltr">Page ${pageNo} of ${total}</span></div>` : "";
  return `<footer class="ftr"><div>${esc(settings.footer)}</div>${pg}</footer>`;
}

/* ---------- measuring host ---------- */
let _fonts = null;
const fontsReady = () => _fonts || (_fonts = (document.fonts && document.fonts.ready ? document.fonts.ready.catch(() => { }) : Promise.resolve()));
function measureHost() {
  let h = document.getElementById("measure");
  if (!h) { h = document.createElement("div"); h.id = "measure"; h.setAttribute("aria-hidden", "true"); h.setAttribute("inert", ""); document.body.appendChild(h); }
  return h;
}

/** Heights of every unit + the usable body height of the first / following sheets (px). */
function measureLayout(id, units, groups) {
  const host = measureHost();
  const probe = (first, total) => `<div class="sheet pg" dir="rtl">${headerHtml(id, first)}<div class="pg-body"></div>${footerHtml(1, total)}</div>`;
  const heads = Object.keys(groups).map(g => `<div class="unit" data-head="${g}">${groups[g].open}${groups[g].head}${groups[g].close}</div>`).join("");
  const body = units.map((u, i) => `<div class="unit" data-u="${i}">${u.group ? groups[u.group].open + u.html + groups[u.group].close : u.html}</div>`).join("");
  host.innerHTML = `<div data-probe="first">${probe(true, 9)}</div><div data-probe="rest">${probe(false, 9)}</div><div class="sheet pg mhost"><div class="pg-body mu">${heads}${body}</div></div>`;
  paint(host);
  const cap = sel => host.querySelector(sel + " .pg-body").getBoundingClientRect().height;
  const h = {};
  host.querySelectorAll("[data-u]").forEach(el => { h[el.dataset.u] = el.getBoundingClientRect().height; });
  const head = {};
  host.querySelectorAll("[data-head]").forEach(el => { head[el.dataset.head] = el.getBoundingClientRect().height; });
  const out = { h: units.map((_, i) => h[i] || 0), head, first: cap('[data-probe="first"]'), rest: cap('[data-probe="rest"]') };
  host.innerHTML = "";
  return out;
}

/* ---------- long text flows across sheets ----------
 * A multi-line field that is taller than FLOW_MIN of a sheet is cut into pieces (one per line, long
 * lines at word boundaries). Each piece is a pagination unit of its own, so the text fills one sheet and
 * continues on the next. Every sheet shows its share in a plain-text editor carrying `data-part`;
 * the document keeps ONE string per field (the pieces are re-joined with the separators that were
 * between them: "\n", " " or nothing). */
const FLOW_MIN = 0.4, FLOW_LINE = 900, FLOW_CUT = 700;
const SEP_CODE = { "\n": "n", " ": "s", "": "e" }, SEP_OF = { n: "\n", s: " ", e: "" };
const partSep = el => (el.dataset.sep in SEP_OF ? SEP_OF[el.dataset.sep] : "\n");
const partsOf = k => Array.from(document.querySelectorAll(`#pages [data-k="${CSS.escape(k)}"][data-part]`));
const partsRead = k => partsOf(k).map((p, n) => (n ? partSep(p) : "") + p.textContent).join("");

function splitFlowText(text) {
  const pieces = [];
  for (const line of text.split("\n")) {
    let rest = line, sep = "\n";
    while (rest.length > FLOW_LINE) {
      let cut = rest.lastIndexOf(" ", FLOW_CUT), hard = cut < FLOW_CUT / 3;
      if (hard) cut = FLOW_CUT;
      pieces.push({ text: rest.slice(0, cut), sep }); rest = rest.slice(hard ? cut : cut + 1); sep = hard ? "" : " ";
    }
    pieces.push({ text: rest, sep });
  }
  pieces[0].sep = "";
  return pieces;
}
const mlOpenHtml = (f, u) => `<tr>${lab(f.ar + (u.part ? " (تابع)" : ""), f.en + (u.part ? " (cont.)" : ""))}<td class="val" colspan="3"><div class="f ml" contenteditable="plaintext-only" spellcheck="false" role="textbox" aria-multiline="true" tabindex="0" aria-label="${esc(f.k)}" data-k="${esc(f.k)}" data-ml="1" data-part="${u.part}" data-sep="${SEP_CODE[u.sepBefore] ?? "n"}">`;

/** Replace each tall multi-line field by its pieces. Returns parallel arrays for pagination (units/h/head) and rendering. */
function flowLongFields(base, m) {
  const units = [], h = [], head = { ...m.head }, groups = { ...base.groups };
  base.units.forEach((u, i) => {
    const text = u.ml ? String(cur.data[u.ml.k] ?? "") : "";
    if (!u.ml || !text || m.h[i] <= FLOW_MIN * m.rest) { units.push(u); h.push(m.h[i]); return; }
    const pieces = splitFlowText(text), host = measureHost(), gk = "ml:" + u.ml.k;
    host.innerHTML = `<div class="sheet pg mhost"><div class="pg-body mu">${GRID_OPEN}<tr>${lab(u.ml.ar, u.ml.en)}<td class="val" colspan="3"><div class="f ml" data-probe-ml>${pieces.map((p, n) => `<div data-ln="${n}">${p.text ? esc(p.text) : "&nbsp;"}</div>`).join("")}</div></td></tr></table></div></div>`;
    const lh = pieces.map((_, n) => host.querySelector(`[data-ln="${n}"]`).getBoundingClientRect().height);
    const rowH = host.querySelector("table.grid").getBoundingClientRect().height;
    head[gk] = Math.max(0, rowH - lh.reduce((a, b) => a + b, 0));
    groups[gk] = { open: unit => mlOpenHtml(u.ml, unit), head: "", close: "</div></td></tr></table>" };
    pieces.forEach((p, n) => { units.push({ key: `${u.key}.l${n}`, group: gk, part: n, sepBefore: p.sep, html: esc(p.text), ml: u.ml }); h.push(lh[n]); });
    host.innerHTML = "";
  });
  return { units, h, head, groups };
}

/* ---------- rendering ---------- */
const LAYOUT = { sig: "", pages: 1, adj: { first: 0, rest: 0 }, form: "" };

function singleSheetHtml(id) {
  const { units, groups } = buildUnits(id, false);
  return `<div class="sheet" id="sheet" dir="rtl" data-form="${id}">${headerHtml(id, true)}${bodyHtml(units, groups, units.map((_, i) => i))}${footerHtml(0, 0)}</div>`;
}

function pagedSheetsHtml(id, units, groups, pages) {
  const total = pages.length;
  return pages.map((idxs, p) => `<div class="sheet pg" dir="rtl" data-form="${id}" data-page="${p + 1}">${headerHtml(id, p === 0)}<div class="pg-body">${bodyHtml(units, groups, idxs)}</div>${footerHtml(p + 1, total)}</div>`).join("");
}

function htmlToNodes(html) { const tpl = document.createElement("template"); tpl.innerHTML = html; return Array.from(tpl.content.childNodes); }

/** Remember / restore the caret so a re-layout never disturbs typing. */
function captureCaret() {
  const el = document.activeElement; if (!el || !el.dataset || !el.dataset.k || !el.closest("#pages")) return null;
  const sel = getSelection(); let s = 0, e = 0;
  if (sel && sel.rangeCount && el.contains(sel.anchorNode)) {
    const r = sel.getRangeAt(0), pre = r.cloneRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset); s = pre.toString().length; e = s + r.toString().length;
  }
  if (el.dataset.part !== undefined) {             // a position inside the whole text, not inside one sheet's piece
    const ps = partsOf(el.dataset.k); let abs = 0;
    for (const [n, p] of ps.entries()) { if (p === el) { abs += s; break; } abs += p.textContent.length + (ps[n + 1] ? partSep(ps[n + 1]).length : 0); }
    return { k: el.dataset.k, s: abs, e: abs + (e - s), flow: true };
  }
  return { k: el.dataset.k, s, e };
}
function restoreCaret(c) {
  if (!c) return;
  let el = document.querySelector(`#pages [data-k="${CSS.escape(c.k)}"]`); if (!el) return;
  if (c.flow) {                                    // find the piece that now holds the caret position
    const ps = partsOf(c.k); if (!ps.length) return;
    let start = 0; el = ps[ps.length - 1];
    for (const [n, p] of ps.entries()) { const end = start + p.textContent.length; if (c.s <= end) { el = p; break; } start = end + (ps[n + 1] ? partSep(ps[n + 1]).length : 0); }
    c = { ...c, s: Math.max(0, c.s - start), e: Math.max(0, c.e - start) };
  }
  el.focus({ preventScroll: true });
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, pos = 0; const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
  let setS = false;
  while ((n = w.nextNode())) {
    const len = n.nodeValue.length;
    if (!setS && pos + len >= c.s) { r.setStart(n, c.s - pos); setS = true; }
    if (setS && pos + len >= c.e) { r.setEnd(n, c.e - pos); break; }
    pos += len;
  }
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
}

/**
 * (Re)build the sheets of the open document.
 * Returns true when the DOM was replaced. `force` re-renders even if the layout did not change.
 */
async function layoutForm(force) {
  if (!cur) return false;
  const id = cur.form, F = FORMS[id], pagesEl = $("#pages");
  if (!F.paginate) {
    const caret = captureCaret();
    pagesEl.replaceChildren(...htmlToNodes(singleSheetHtml(id)));
    LAYOUT.sig = ""; LAYOUT.pages = 1; LAYOUT.form = id;
    paint(); restoreCaret(caret); updatePageInfo(); return true;
  }
  await fontsReady();
  if (!cur || cur.form !== id) return false;
  const base = buildUnits(id, true);              // measuring copy (photos as placeholders)
  const real = buildUnits(id, false);             // same keys, real <img> sources
  const m = measureLayout(id, base.units, base.groups);
  const fl = flowLongFields(base, m);             // tall multi-line fields become line pieces
  const mu = fl.units.map((u, i) => ({ h: fl.h[i], keepNext: u.keepNext, group: u.group, head: u.group ? fl.head[u.group] : 0 }));
  const keys = fl.units.map(u => u.key);
  const realByKey = new Map(real.units.map(u => [u.key, u]));
  const realUnits = fl.units.map(u => realByKey.get(u.key) || u);   // real <img> units; flow pieces are identical in both copies
  let rendered = false;
  for (let iter = 0; iter < 4; iter++) {
    const pages = paginate(mu, { first: m.first - LAYOUT.adj.first, rest: m.rest - LAYOUT.adj.rest });
    const sig = layoutSignature(pages, keys);
    if (!force && !rendered && sig === LAYOUT.sig && LAYOUT.form === id) return false;
    const caret = rendered ? null : captureCaret();
    pagesEl.replaceChildren(...htmlToNodes(pagedSheetsHtml(id, realUnits, fl.groups, pages)));
    LAYOUT.sig = sig; LAYOUT.pages = pages.length; LAYOUT.form = id; rendered = true;
    paint(); if (caret) restoreCaret(caret);
    // self-check: if any sheet overflowed (sub-pixel table borders, late font swap…), tighten and retry
    let worst = 0, which = "rest";
    pagesEl.querySelectorAll(".pg-body").forEach((b, i) => { const o = b.scrollHeight - b.clientHeight; if (o > worst) { worst = o; which = i === 0 ? "first" : "rest"; } });
    if (worst <= 1) break;
    LAYOUT.adj[which] += worst + 2;
  }
  updatePageInfo();
  return true;
}
const relayoutSoon = debounce(() => { layoutForm(false).then(changed => { if (changed) { fit(); const a = document.activeElement; if (a && a.scrollIntoView) a.scrollIntoView({ block: "nearest", inline: "nearest" }); } }); }, 260);

/* ---------- painting values into the sheets ---------- */
/** Text of an editable field. Plain-text multi-line editors keep their raw text (a just-typed trailing newline must survive a re-layout; it is trimmed on save). */
const fieldRead = el => el.dataset.part !== undefined ? partsRead(el.dataset.k)
  : el.getAttribute("contenteditable") === "plaintext-only" ? el.textContent
  : el.dataset.ml ? el.innerText.replace(/\s+$/, "") : el.textContent.trim();
function paint(root = document.getElementById("pages"), data = cur && cur.data) {
  if (!root || !data) return;
  root.querySelectorAll("[data-k]").forEach(el => {
    if (el.dataset.part !== undefined) return;       // pieces of a flowing text come from the layout, they are not painted
    const v = data[el.dataset.k], s = v == null ? "" : String(v);
    if (el.isContentEditable ? fieldRead(el) !== s : el.textContent !== s) el.textContent = s;
  });
  root.querySelectorAll(".opt").forEach(el => {
    const v = data[el.dataset.ok], on = el.dataset.multi ? (Array.isArray(v) && v.includes(el.dataset.ov)) : v === el.dataset.ov;
    el.classList.toggle("on", !!on); el.setAttribute("aria-checked", on ? "true" : "false");
  });
  root.querySelectorAll("[data-bind]").forEach(el => { el.textContent = data[el.dataset.bind] || ""; });
}
