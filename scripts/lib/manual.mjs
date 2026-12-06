// User-manual generator.
//
//   features.json  (hand-written, Arabic + English)  ┐
//   src/js/02-forms.js  (the form definitions)       ├─►  in-app Help (MANUAL_DATA)
//   package.json  (version)                          │    docs/MANUAL.ar.md · docs/MANUAL.en.md · docs/manual.html
//   the buttons/dialogs found in the code            ┘    + a list of problems (the build fails if there is any)
//
// The manual cannot fall behind: every form is described from its definition, every button/dialog in the
// code must be claimed by a feature, both languages must have the same structure, and the changelog must
// carry the current version. Output is deterministic (no clocks), so `--check` can compare it with the files.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ROOT } from "../i18n-scan.mjs";

const rd = f => fs.readFileSync(path.join(ROOT, f), "utf8");
const LANGS = ["ar", "en"];
const hasArabic = s => /[؀-ۿ]/.test(s);

export const readFeatures = () => JSON.parse(rd("features.json"));
export const readVersion = () => JSON.parse(rd("package.json")).version;

/** The form definitions, loaded from the real source file. */
export function loadForms() {
  const ctx = vm.createContext({});
  vm.runInContext(rd("src/js/02-forms.js") + "\n;globalThis.__out = { FORMS, ORDER };", ctx, { filename: "02-forms.js" });
  return JSON.parse(JSON.stringify(ctx.__out));
}

/** Every <button>/<dialog> id the interface contains (template + buttons built in JS). */
export function collectUiIds() {
  const ids = new Set();
  for (const m of rd("src/index.template.html").matchAll(/<(?:button|dialog)\b[^>]*\bid="([^"]+)"/g)) ids.add(m[1]);
  for (const f of fs.readdirSync(path.join(ROOT, "src/js")).filter(f => f.endsWith(".js")))
    for (const m of rd("src/js/" + f).matchAll(/<button\b[^>]*\bid="([^"]+)"/g)) ids.add(m[1]);
  return [...ids].sort();
}

/* ------------------------------------------------------------------ mini markup */
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** @returns blocks: {t:"p"|"h"|"tip"|"ul"|"ol", x?|items?} */
export function parseBody(lines) {
  const out = []; let m;
  for (const raw of lines) {
    if ((m = /^## (.*)$/.exec(raw))) out.push({ t: "h", x: m[1] });
    else if ((m = /^> (.*)$/.exec(raw))) out.push({ t: "tip", x: m[1] });
    else if ((m = /^- (.*)$/.exec(raw))) { const l = out[out.length - 1]; if (l && l.t === "ul") l.items.push(m[1]); else out.push({ t: "ul", items: [m[1]] }); }
    else if ((m = /^\d+\. (.*)$/.exec(raw))) { const l = out[out.length - 1]; if (l && l.t === "ol") l.items.push(m[1]); else out.push({ t: "ol", items: [m[1]] }); }
    else out.push({ t: "p", x: raw });
  }
  return out;
}
const inlineHtml = s => esc(s)
  .replace(/`([^`]+)`/g, "<code>$1</code>")
  .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
  .replace(/\[([^\]]+)\]\(#([a-z0-9-]+)\)/g, '<a href="#h-$2" data-sec="$2">$1</a>');
const inlineMd = s => s.replace(/\[([^\]]+)\]\(#([a-z0-9-]+)\)/g, "[$1](#$2)");
const TIP = { ar: "ملاحظة", en: "Note" };

export function blocksHtml(blocks, L) {
  return blocks.map(b => b.t === "h" ? `<h4>${inlineHtml(b.x)}</h4>`
    : b.t === "p" ? `<p>${inlineHtml(b.x)}</p>`
    : b.t === "tip" ? `<p class="tip"><b>${TIP[L]}:</b> ${inlineHtml(b.x)}</p>`
    : `<${b.t}>${b.items.map(i => `<li>${inlineHtml(i)}</li>`).join("")}</${b.t}>`).join("\n");
}
export function blocksMd(blocks, L) {
  return blocks.map(b => b.t === "h" ? `### ${inlineMd(b.x)}`
    : b.t === "p" ? inlineMd(b.x)
    : b.t === "tip" ? `> **${TIP[L]}:** ${inlineMd(b.x)}`
    : b.items.map((i, n) => (b.t === "ol" ? `${n + 1}. ` : "- ") + inlineMd(i)).join("\n")).join("\n\n");
}

/* ------------------------------------------------------------------ the generated "Forms" chapter */
const FL = {
  ar: { intro: n => `يضم النظام ${n} نماذج جاهزة للطباعة والتصدير. يُرقَّم كل مستند تلقائيًا بالصيغة: بادئة النموذج + السنة + تسلسل (مثل \`MR-2026-0001\`)، وتُضبط البادئة وبداية التسلسل من [الإعدادات](#settings).`, code: "رمز النموذج", num: "رقم المستند", noNum: "بلا رقم تسلسلي", from: "يمكن الاستيراد من", req: "الحقول الإلزامية", secs: "الأقسام", cols: "أعمدة الجدول", sigs: "التواقيع", paged: "صفحات متعددة", pagedV: "تُضاف صفحات تلقائيًا", table: "الجدول" },
  en: { intro: n => `The system includes ${n} forms ready to print and export. Every document is numbered automatically as: form prefix + year + sequence (for example \`MR-2026-0001\`); the prefix and the starting sequence are set in [Settings](#settings).`, code: "Form code", num: "Document number", noNum: "no serial number", from: "Can import from", req: "Required fields", secs: "Sections", cols: "Table columns", sigs: "Signatures", paged: "Pages", pagedV: "grows automatically onto extra pages", table: "Table" }
};
function formsLines(L, F, forms) {
  const { FORMS, ORDER } = forms, T = FL[L], lab = f => f[L];
  const lines = [T.intro(ORDER.length)];
  for (const id of ORDER) {
    const f = FORMS[id], info = F.forms[id];
    const fields = f.blocks.filter(b => b.t === "fields").flatMap(b => b.rows.flat());
    const label = k => { const x = fields.find(y => y.k === k); return x ? lab(x) : k; };
    const hasNo = fields.some(x => x.k === "no");
    lines.push(`## ${lab(f)}`, info.purpose[L]);
    lines.push(`- **${T.code}**: \`${f.code}\``);
    lines.push(`- **${T.num}**: ${hasNo ? `\`${f.prefix}-YYYY-0001\`` : T.noNum}`);
    if (f.from && f.from.length) lines.push(`- **${T.from}**: ${f.from.map(x => lab(FORMS[x])).join(L === "ar" ? "، " : ", ")}`);
    lines.push(`- **${T.req}**: ${f.required.map(label).join(L === "ar" ? "، " : ", ")}`);
    lines.push(`- **${T.secs}**: ${f.blocks.filter(b => b.t === "bar").map(lab).join(L === "ar" ? " · " : " · ")}`);
    for (const b of f.blocks.filter(b => b.t === "table")) lines.push(`- **${T.cols}**: ${b.cols.map(lab).join(L === "ar" ? "، " : ", ")}`);
    const sig = f.blocks.find(b => b.t === "sig"); if (sig) lines.push(`- **${T.sigs}**: ${sig.roles.map(r => r[L === "ar" ? 0 : 1]).join(L === "ar" ? "، " : ", ")}`);
    if (f.paginate) lines.push(`- **${T.paged}**: ${T.pagedV}`);
    lines.push(`> ${info.tip[L]}`);
  }
  return lines;
}

/* ------------------------------------------------------------------ sections */
// The licence notice shown at the end of the "About" chapter of the in-app Help and of the generated manuals.
// It must agree with LICENSE (a unit test checks the holder and the licence name).
const LICENCE_NOTE = {
  ar: ["## الترخيص", "«سند» © 2026 Seyofi Intelligent Core، بترخيص PolyForm Shield 1.0.0: استخدامه مجاني حتى داخل الشركات والجهات الحكومية، وتعديله لاستخدامك الخاص مسموح، ويُمنع استخدامه لتقديم منتج ينافس «سند». للاستخدام التجاري أو غيره اطلب ترخيصًا من المالك. المكتبات المضمّنة وخط Cairo لكلٍّ منها ترخيصه."],
  en: ["## Licence", "Sanad © 2026 Seyofi Intelligent Core, under the PolyForm Shield License 1.0.0: free to use, including inside companies and government bodies; you may change it for your own use; you may not use it to provide a product that competes with Sanad. For commercial or other uses, ask the owner for a licence. The embedded libraries and the Cairo font keep their own licences."]
};
const TITLES = {
  overview: { ar: "عن النظام", en: "About the system" },
  forms: { ar: "النماذج", en: "The forms" },
  shortcuts: { ar: "اختصارات لوحة المفاتيح", en: "Keyboard shortcuts" },
  faq: { ar: "أسئلة شائعة", en: "FAQ" },
  about: { ar: "ما الجديد وسجل الإصدارات", en: "What's new and release history" }
};
function sections(L, F, forms, version) {
  const S = [];
  const add = (id, title, lines) => S.push({ id, title, blocks: parseBody(lines) });
  add("overview", TITLES.overview[L], [...F.intro[L], `**${L === "ar" ? "الخصوصية" : "Privacy"}:** ${F.privacy[L]}`]);
  const byId = Object.fromEntries(F.features.map(f => [f.id, f]));
  const feat = id => add(id, byId[id].title[L], byId[id].body[L]);
  feat("start");
  add("forms", TITLES.forms[L], formsLines(L, F, forms));
  for (const f of F.features) if (f.id !== "start" && f.id !== "help") feat(f.id);
  add("shortcuts", TITLES.shortcuts[L], F.shortcuts.map(s => `- \`${s.keys}\` — ${s[L]}`));
  add("faq", TITLES.faq[L], F.faq.flatMap(x => [`## ${x.q[L]}`, x.a[L]]));
  feat("help");
  add("about", TITLES.about[L], [...F.changelog.flatMap(c => [`## ${L === "ar" ? "الإصدار" : "Version"} ${c.version} — ${c.date}`, ...c[L].map(x => `- ${x}`)]), ...LICENCE_NOTE[L]]);
  return S;
}

/* ------------------------------------------------------------------ validation */
export function validate(F, forms, version = readVersion(), uiIds = collectUiIds()) {
  const P = [], { FORMS, ORDER } = forms;
  const both = (o, where) => { for (const L of LANGS) if (!o || typeof o[L] !== "string" || !o[L].trim()) P.push(`${where}: missing "${L}" text`); };
  const lang = (s, L, where) => { if (typeof s !== "string") return; if (L === "ar" && !hasArabic(s)) P.push(`${where}: the Arabic text has no Arabic letters`); if (L === "en" && hasArabic(s)) P.push(`${where}: the English text contains Arabic letters`); };
  if (F.version !== version) P.push(`features.json "version" (${F.version}) must equal package.json version (${version})`);
  if (!F.changelog || !F.changelog.length || F.changelog[0].version !== version) P.push(`the first changelog entry must be for the current version ${version} — describe what changed`);
  const semver = /^\d+\.\d+\.\d+$/;
  for (const c of F.changelog || []) {
    if (!semver.test(c.version) || !/^\d{4}-\d{2}-\d{2}$/.test(c.date)) P.push(`changelog ${c.version}: version/date format`);
    for (const L of LANGS) { if (!Array.isArray(c[L]) || !c[L].length) P.push(`changelog ${c.version}: no "${L}" entries`); else c[L].forEach(x => lang(x, L, `changelog ${c.version}`)); }
    if ((c.ar || []).length !== (c.en || []).length) P.push(`changelog ${c.version}: Arabic and English must have the same number of entries`);
  }
  for (const L of LANGS) (F.intro[L] || []).forEach(x => lang(x, L, "intro")); both(F.privacy, "privacy"); lang(F.privacy.ar, "ar", "privacy"); lang(F.privacy.en, "en", "privacy");
  // forms
  for (const id of ORDER) { const i = F.forms[id]; if (!i) { P.push(`forms.${id}: no description in features.json`); continue; } both(i.purpose, `forms.${id}.purpose`); both(i.tip, `forms.${id}.tip`); }
  for (const id of Object.keys(F.forms)) if (!FORMS[id]) P.push(`forms.${id}: no such form in the code`);
  // features
  const ids = new Set(), claimed = new Map();
  for (const f of F.features) {
    if (!/^[a-z][a-z0-9-]*$/.test(f.id)) P.push(`feature id "${f.id}" must be lower-case kebab-case`);
    if (ids.has(f.id)) P.push(`duplicate feature id "${f.id}"`); ids.add(f.id);
    both(f.title, `feature ${f.id}.title`);
    for (const L of LANGS) { if (!Array.isArray(f.body && f.body[L]) || !f.body[L].length) P.push(`feature ${f.id}: empty "${L}" body`); else f.body[L].forEach(x => lang(x, L, `feature ${f.id}`)); }
    if (f.body && f.body.ar && f.body.en) {
      const sig = L => parseBody(f.body[L]).map(b => b.t + (b.items ? ":" + b.items.length : "")).join(",");
      if (sig("ar") !== sig("en")) P.push(`feature ${f.id}: Arabic and English must have the same structure (paragraphs / lists / headings) — ar: ${sig("ar")} · en: ${sig("en")}`);
    }
    for (const u of f.ui || []) { if (claimed.has(u)) P.push(`ui id "${u}" is claimed by both "${claimed.get(u)}" and "${f.id}"`); claimed.set(u, f.id); }
  }
  for (const req of ["start", "help"]) if (!ids.has(req)) P.push(`feature "${req}" is required`);
  const undoc = new Set((F.undocumented && F.undocumented.ids) || []);
  for (const u of uiIds) if (!claimed.has(u) && !undoc.has(u)) P.push(`the interface has a new button/dialog "#${u}" that no feature documents — add it to a feature's "ui" list in features.json (and describe it in both languages)`);
  for (const u of claimed.keys()) if (!uiIds.includes(u)) P.push(`feature "${claimed.get(u)}" claims "#${u}" which no longer exists in the code`);
  for (const u of undoc) if (!uiIds.includes(u)) P.push(`"undocumented" lists "#${u}" which no longer exists`);
  // links
  const known = new Set([...ids, "overview", "forms", "shortcuts", "faq", "about"]);
  const all = [...F.features.flatMap(f => [...f.body.ar, ...f.body.en]), ...Object.values(F.forms).flatMap(i => [i.purpose.ar, i.purpose.en, i.tip.ar, i.tip.en]), ...F.faq.flatMap(x => [x.a.ar, x.a.en])];
  for (const s of all) for (const m of String(s).matchAll(/\]\(#([a-z0-9-]+)\)/g)) if (!known.has(m[1])) P.push(`broken link to section "#${m[1]}"`);
  // shortcuts / faq
  F.shortcuts.forEach((s, i) => { both(s, `shortcuts[${i}]`); if (!s.keys) P.push(`shortcuts[${i}]: keys missing`); lang(s.ar, "ar", `shortcuts[${i}]`); lang(s.en, "en", `shortcuts[${i}]`); });
  F.faq.forEach((x, i) => { both(x.q, `faq[${i}].q`); both(x.a, `faq[${i}].a`); lang(x.q.ar, "ar", `faq[${i}]`); lang(x.q.en, "en", `faq[${i}]`); lang(x.a.en, "en", `faq[${i}]`); });
  return P;
}

/* ------------------------------------------------------------------ outputs */
const CSS = `:root{--ink:#232C86;--deep:#141A52;--red:#D2392C;--paper:#F3F5F9;--ok:#177A5B}
*{box-sizing:border-box}body{margin:0;font:16px/1.75 Cairo,"Segoe UI",Tahoma,sans-serif;color:#1c2038;background:var(--paper)}
header.top{background:var(--deep);color:#fff;padding:14px 22px;display:flex;gap:14px;align-items:center;flex-wrap:wrap;position:sticky;top:0;z-index:5}
header.top b{font-size:18px}header.top span{opacity:.75;font-size:13px}header.top .sp{flex:1}
header.top button{background:#fff;color:var(--deep);border:0;border-radius:8px;padding:6px 14px;font:inherit;cursor:pointer}
header.top button.on{background:var(--red);color:#fff}
main{max-width:860px;margin:0 auto;padding:26px 22px 80px}main[hidden]{display:none}
nav.toc{background:#fff;border:1px solid #d9deea;border-radius:12px;padding:12px 22px;margin:0 0 26px}nav.toc a{display:block;color:var(--ink);text-decoration:none;padding:2px 0}
section{background:#fff;border:1px solid #d9deea;border-radius:12px;padding:6px 22px 14px;margin:0 0 18px}
h2{color:var(--deep);border-bottom:3px solid var(--red);padding-bottom:6px;margin:18px 0 10px;font-size:22px}h4{color:var(--ink);margin:16px 0 4px;font-size:17px}
code{background:#eceff7;border-radius:4px;padding:1px 6px;font-size:.92em;direction:ltr;unicode-bidi:embed}
.tip{background:#eaf6f1;border-inline-start:4px solid var(--ok);padding:8px 12px;border-radius:6px}
ul,ol{padding-inline-start:26px}a{color:var(--ink)}
@media print{header.top{display:none}body{background:#fff}section{break-inside:avoid-page;border:0}}`;

/** CHANGELOG.md — generated from features.json so the repository's change history and the manual never disagree. */
export function changelogMd(F) {
  const part = (L, heading) => "## " + heading + "\n\n" + F.changelog.map(e => "### " + e.version + " — " + e.date + "\n\n" + e[L].map(x => "- " + x).join("\n")).join("\n\n");
  const note = "> Generated from `features.json` — do not edit by hand (run `npm run docs`). ملف مولَّد تلقائيًا من `features.json`.";
  return "# Changelog · سجل التغييرات\n\n" + note + "\n\n" + part("en", "English") + "\n\n<div dir=\"rtl\">\n\n" + part("ar", "العربية") + "\n\n</div>\n";
}

export function buildManual() {
  const F = readFeatures(), forms = loadForms(), version = readVersion();
  const problems = validate(F, forms, version);
  if (problems.length) throw new Error("features.json / the interface do not agree — fix these before building:\n - " + problems.join("\n - "));
  const app = {}, md = {}, htmlMain = {};
  for (const L of LANGS) {
    const S = sections(L, F, forms, version);
    app[L] = S.map(s => ({ id: s.id, title: s.title, html: blocksHtml(s.blocks, L) }));
    const title = L === "ar" ? `سند — دليل المستخدم (الإصدار ${version})` : `Sanad — User manual (version ${version})`;
    const note = L === "ar" ? "ملف مولَّد تلقائيًا من `features.json` وتعريفات النماذج — لا تعدّله يدويًا (شغّل `npm run docs`)." : "Generated automatically from `features.json` and the form definitions — do not edit by hand (run `npm run docs`).";
    const toc = S.map((s, i) => `- [${i + 1}. ${s.title}](#${s.id})`).join("\n");
    const body = S.map((s, i) => `<a id="${s.id}"></a>\n\n## ${i + 1}. ${s.title}\n\n${blocksMd(s.blocks, L)}`).join("\n\n");
    const other = L === "ar" ? "[English](MANUAL.en.md)" : "[العربية](MANUAL.ar.md)";
    const text = `# ${title}\n\n> ${note}\n\n${other}\n\n## ${L === "ar" ? "المحتويات" : "Contents"}\n\n${toc}\n\n${body}\n`;
    md[L] = L === "ar" ? `<div dir="rtl">\n\n${text}\n</div>\n` : text;
    htmlMain[L] = `<main lang="${L}" dir="${L === "ar" ? "rtl" : "ltr"}"${L === "en" ? " hidden" : ""} id="m-${L}"><h1>${esc(title)}</h1><nav class="toc">${S.map((s, i) => `<a href="#${L}-${s.id}">${i + 1}. ${esc(s.title)}</a>`).join("")}</nav>${S.map((s, i) => `<section id="${L}-${s.id}"><h2>${i + 1}. ${esc(s.title)}</h2>${blocksHtml(s.blocks, L).replace(/href="#h-([a-z0-9-]+)"( data-sec="[^"]*")?/g, `href="#${L}-$1"`)}</section>`).join("\n")}</main>`;
  }
  const html = `<!doctype html>\n<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sanad — دليل المستخدم / User manual</title><style>${CSS}</style></head><body>
<header class="top"><b>سند · Sanad</b><span>v${version}</span><span class="sp"></span><button id="b-ar" class="on" type="button">العربية</button><button id="b-en" type="button">English</button><button type="button" onclick="print()">⎙</button></header>
${htmlMain.ar}\n${htmlMain.en}
<script>for(const L of["ar","en"])document.getElementById("b-"+L).onclick=()=>{for(const M of["ar","en"]){document.getElementById("m-"+M).hidden=M!==L;document.getElementById("b-"+M).classList.toggle("on",M===L)}document.documentElement.lang=L;document.documentElement.dir=L==="ar"?"rtl":"ltr";scrollTo(0,0)}</script></body></html>\n`;
  return { app, md, html, version, files: { "docs/MANUAL.ar.md": md.ar, "docs/MANUAL.en.md": md.en, "docs/manual.html": html, "CHANGELOG.md": changelogMd(F) } };
}

/** Write the generated documentation files. */
export function writeDocs(m = buildManual()) {
  fs.mkdirSync(path.join(ROOT, "docs"), { recursive: true });
  for (const [f, text] of Object.entries(m.files)) fs.writeFileSync(path.join(ROOT, f), text);
  return Object.keys(m.files);
}
/** Which generated files on disk differ from what the sources produce now? */
export function staleDocs(m = buildManual()) {
  return Object.entries(m.files).filter(([f, text]) => !fs.existsSync(path.join(ROOT, f)) || fs.readFileSync(path.join(ROOT, f), "utf8") !== text).map(([f]) => f);
}
