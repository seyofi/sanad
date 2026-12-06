import { test } from "node:test";
import { noPrivateText } from "./privacy.mjs";
import assert from "node:assert/strict";
import { load, plain } from "./load.mjs";

const { get } = await load();
const defaults = () => plain(get("defaultSettings")());
const norm = s => plain(get("normalizeSettings")(s));

test("factory settings are virgin: no company, user, project, logo or footer", () => {
  const s = defaults();
  for (const k of ["company", "footer", "user", "project", "logo"]) assert.equal(s[k], "", k);
  assert.deepEqual(s.projects, []);
  assert.equal(s.firstRunDone, false, "the setup wizard must run on first use");
  assert.equal(s.lang, "", "language is detected, not preset");
  assert.equal(s.vat, 15);
});

test("factory settings enable every form with numbering from 1", () => {
  const s = defaults(), order = get("ORDER");
  assert.equal(Object.keys(s.forms).length, order.length);
  for (const id of order) {
    assert.equal(s.forms[id].on, true);
    assert.equal(s.num.forms[id].start, 1);
    assert.equal(s.num.forms[id].prefix, get("FORMS")[id].prefix);
  }
});

test("factory settings contain no company-specific text", () => {
  const json = JSON.stringify(defaults());
  noPrivateText(assert, json, "the factory settings"); assert.ok(!json.includes("data:image"), "no embedded image");
});

test("normalizeSettings: garbage in → defaults out", () => {
  for (const g of [null, undefined, 5, "text", [], true]) assert.deepEqual(norm(g), defaults());
});

test("normalizeSettings migrates the oldest settings shapes", () => {
  assert.equal(norm({ year: 2024 }).num.year, 2024);
  assert.deepEqual(norm({ project: "Tower A" }).projects, ["Tower A"]);
  assert.deepEqual(norm({ project: "   " }).projects, [], "an empty legacy project must not become a blank list entry");
  assert.deepEqual(norm({ projects: ["A", "B"], project: "B" }).projects, ["A", "B"]);
});

test("normalizeSettings keeps user values and fills in missing ones", () => {
  const s = norm({ company: "Acme", num: { digits: 6 }, out: { pdfq: "low" } });
  assert.equal(s.company, "Acme");
  assert.equal(s.num.digits, 6);
  assert.equal(s.num.forms.MR.prefix, "MR", "deep-merged with defaults");
  assert.equal(s.out.pdfq, "low");
  assert.equal(s.out.desk, "folder");
});

test("normalizeSettings validates language, words language, VAT and digit count", () => {
  assert.equal(norm({ lang: "fr" }).lang, "");
  assert.equal(norm({ lang: "en" }).lang, "en");
  assert.equal(norm({ wordsLang: "zz" }).wordsLang, "ar");
  assert.equal(norm({ wordsLang: "both" }).wordsLang, "both");
  assert.equal(norm({ vat: 500 }).vat, 100);
  assert.equal(norm({ vat: -5 }).vat, 0);
  assert.equal(norm({ vat: "abc" }).vat, 15);
  assert.equal(norm({ vat: "7.5" }).vat, 7.5);
  assert.equal(norm({ num: { digits: 99 } }).num.digits, 8);
  assert.equal(norm({ num: { digits: 0 } }).num.digits, 4);
  assert.equal(norm({ num: { digits: "x" } }).num.digits, 4);
  assert.equal(norm({ projects: "not-an-array" }).projects.length, 0);
});

function withNum(over) {
  const s = defaults(); s.num = { ...s.num, autoYear: false, year: 2030, ...over };
  return s;
}

test("numbering: PREFIX-YEAR-NNNN, starting at 1", () => {
  const s = withNum({});
  assert.equal(get("nextNoFor")("MR", [], s), "MR-2030-0001");
  assert.equal(get("nextNoFor")("SVR", [], s), "SVR-2030-0001");
});

test("numbering: next = highest saved + 1 per form, ignoring other forms and other years", () => {
  const s = withNum({});
  const recs = [{ form: "MR", no: "MR-2030-0007" }, { form: "MR", no: "MR-2030-0003" }, { form: "MR", no: "MR-2029-0099" }, { form: "PO", no: "PO-2030-0050" }, { form: "MR", no: "" }];
  assert.equal(get("nextNoFor")("MR", recs, s), "MR-2030-0008");
  assert.equal(get("nextNoFor")("PO", recs, s), "PO-2030-0051");
  assert.equal(get("nextNoFor")("GRN", recs, s), "GRN-2030-0001");
});

test("numbering: respects 'start from', digits, and the no-year style", () => {
  const s = withNum({ digits: 3, withYear: false }); s.num.forms.MR.start = 100;
  assert.equal(get("nextNoFor")("MR", [], s), "MR-100");
  assert.equal(get("nextNoFor")("MR", [{ form: "MR", no: "MR-150" }], s), "MR-151");
  assert.equal(get("fmtNo")("PO", 7, s), "PO-007");
});

test("numbering: autoYear follows the current calendar year", () => {
  const s = defaults(); s.num.autoYear = true;
  assert.equal(get("numYear")(s), new Date().getFullYear());
  s.num.autoYear = false; s.num.year = 1999;
  assert.equal(get("numYear")(s), 1999);
});

test("numbering: a custom prefix is honoured", () => {
  const s = withNum({}); s.num.forms.MR.prefix = "REQ";
  assert.equal(get("nextNoFor")("MR", [{ form: "MR", no: "REQ-2030-0004" }], s), "REQ-2030-0005");
});

test("rolesFor: default unless the user typed at least two roles", () => {
  const def = [["أ", "A"], ["ب", "B"]], s = defaults(), roles = get("rolesFor");
  assert.deepEqual(plain(roles("MR", def, s)), def);
  s.forms.MR.roles = "مدير | Manager\nمهندس | Engineer";
  assert.deepEqual(plain(roles("MR", def, s)), [["مدير", "Manager"], ["مهندس", "Engineer"]]);
  s.forms.MR.roles = "فقط واحد";
  assert.deepEqual(plain(roles("MR", def, s)), def, "one role is not a signature block");
  s.forms.MR.roles = "a\nb\nc\nd\ne\nf\ng\nh";
  assert.equal(roles("MR", def, s).length, 6, "capped at six");
  s.forms.MR.roles = "مدير\n\n  \nمهندس | Eng";
  assert.deepEqual(plain(roles("MR", def, s)), [["مدير", ""], ["مهندس", "Eng"]], "blank lines ignored, missing English left empty");
});

test("settings round-trip through storage and survive corrupt JSON", async () => {
  const L = await load();
  L.run(`settings.company = "Acme"; settings.projects = ["P1"]; settings.vat = 5; saveSettings()`);
  assert.ok(L.ctx.localStorage.getItem("fs_settings_v1").includes("Acme"));
  L.run("settings = loadSettings()");
  assert.equal(L.get("settings.company"), "Acme");
  assert.equal(L.get("settings.vat"), 5);
  L.ctx.localStorage.setItem("fs_settings_v1", "{not json");
  L.run("settings = loadSettings()");
  assert.equal(L.get("settings.company"), "", "corrupt storage falls back to factory settings");
  assert.equal(L.get("settings.vat"), 15);
});

test("saveSettings reports failure when storage is full or blocked", async () => {
  const L = await load();
  L.ctx.localStorage.setItem = () => { throw new Error("QuotaExceededError"); };
  assert.equal(L.run("saveSettings()"), false);
});

/* ---- hostile or hand-edited settings can never break startup (regression: {"forms":null} used to make the app fail to render) ---- */
const usable = s => {   // everything the application dereferences at start-up and when numbering / rendering documents
  const order = get("ORDER"), F = get("FORMS");
  for (const id of order) {
    assert.equal(typeof s.forms[id].on, "boolean", id + ".on");
    assert.equal(typeof s.forms[id].roles, "string", id + ".roles");
    assert.equal(typeof s.num.forms[id].prefix, "string", id + ".prefix"); assert.ok(s.num.forms[id].prefix.length > 0);
    assert.ok(Number.isInteger(s.num.forms[id].start) && s.num.forms[id].start >= 1, id + ".start");
  }
  assert.ok(Array.isArray(s.projects) && Array.isArray(s.out.auto));
  assert.equal(typeof s.logo, "string"); assert.equal(typeof s.company, "string");
  assert.ok(s.num.digits >= 1 && s.num.digits <= 8 && Number.isFinite(s.vat));
  assert.ok(F.MR && s.num.forms.MR.prefix);
};

test("normalizeSettings: wrong types anywhere fall back to the defaults instead of breaking the app", () => {
  const bad = [
    { forms: null }, { forms: 5 }, { forms: "x" }, { forms: [] }, { forms: { PO: null } }, { forms: { PO: { roles: 5, on: "yes" } } }, { forms: { PO: 7 } },
    { num: null }, { num: 5 }, { num: { forms: null } }, { num: { forms: 5 } }, { num: { forms: { MR: null } } }, { num: { forms: { MR: { prefix: 5, start: "x" } } } },
    { num: { digits: {} , year: [], autoYear: "no" } }, { out: null }, { out: { auto: "pdf", desk: 5, mobile: {}, pdfq: [] } }, { projects: 5 }, { projects: [1, null, {}, "ok"] },
    { company: 5 }, { company: {} }, { footer: [] }, { user: false }, { logo: 5 }, { logo: {} }, { suggest: "yes" }, { backupDays: "many" }, { firstRunDone: 1 },
    JSON.parse('{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"forms":{"__proto__":{"on":false}}}')
  ];
  for (const b of bad) { let s; assert.doesNotThrow(() => { s = norm(b); }, JSON.stringify(b)); usable(s); }
  assert.equal({}.polluted, undefined, "Object.prototype was not polluted");
  assert.deepEqual(norm({ forms: null }), defaults(), "a wrong type is replaced by the factory value");
  assert.deepEqual(norm({ projects: [1, null, {}, " ok "] }).projects, ["ok"], "only text entries survive, trimmed");
});

test("normalizeSettings: a logo must be an embedded image — a web address is dropped (the offline app must never call out)", () => {
  const png = "data:image/png;base64,iVBORw0KGgo=";
  assert.equal(norm({ logo: png }).logo, png);
  assert.equal(norm({ logo: "data:image/jpeg;base64,/9j/4AAQ" }).logo, "data:image/jpeg;base64,/9j/4AAQ");
  for (const bad of ["https://tracker.example/p.png?u=1", "http://x/y.png", "//x/y.png", "javascript:alert(1)", "data:text/html;base64,PHNjcmlwdD4=", "data:image/svg+xml;base64,PHN2Zz4=",
    "data:image/png;base64,AAAA\"onerror=\"alert(1)", "data:image/png,<svg>", "", null, 42]) assert.equal(norm({ logo: bad }).logo, "", String(bad));
});

test("normalizeSettings: unknown keys are dropped, valid values are kept, ranges are enforced", () => {
  const s = norm({ evil: "x", lang: "en", company: "Acme", num: { year: 2031, autoYear: false, digits: "6", withYear: false, forms: { PO: { prefix: " P O/1 ", start: "12" } } }, out: { desk: "ask", mobile: "download", auto: ["pdf", "word"], pdfq: "normal" }, backupDays: 30, suggest: false });
  assert.equal(s.evil, undefined);
  assert.deepEqual([s.lang, s.company, s.num.year, s.num.autoYear, s.num.digits, s.num.withYear], ["en", "Acme", 2031, false, 6, false]);
  assert.deepEqual(s.num.forms.PO, { prefix: "PO1", start: 12 }, "illegal characters are stripped from a prefix");
  assert.deepEqual(s.out, { desk: "ask", mobile: "download", auto: ["pdf", "word"], pdfq: "normal" });
  assert.equal(s.backupDays, 30); assert.equal(s.suggest, false);
  assert.equal(norm({ num: { year: 99999 } }).num.year, 2200); assert.equal(norm({ num: { forms: { MR: { start: -4 } } } }).num.forms.MR.start, 1);
  assert.equal(norm({ company: "x".repeat(5000) }).company.length, 300, "text is length-limited");
});

test("normalizeSettings is idempotent and does not modify its input", () => {
  const input = { year: 2024, project: "T", company: "A", forms: { MR: { on: false } } }, copy = JSON.stringify(input);
  const once = norm(input); assert.equal(JSON.stringify(input), copy, "input untouched");
  assert.deepEqual(norm(once), once);
});

test("settingsFromFile: only a real settings file is accepted — a document, a backup, {} or text never resets the settings", () => {
  const from = get("settingsFromFile"), sf = x => { const r = from(x); return r === null ? null : plain(r); };
  assert.deepEqual(sf({ app: "sanad-settings", settings: { company: "A" } }), { company: "A" }, "the app's own export");
  assert.deepEqual(sf({ company: "A", num: {} }), { company: "A", num: {} }, "a bare settings object");
  assert.deepEqual(sf({ settings: { vat: 5 } }), { vat: 5 });
  for (const bad of [null, undefined, 5, "text", [], {}, { x: 1 }, { app: "sanad-settings" }, { app: "sanad-settings", settings: 5 },
    { id: "r1", form: "MR", no: "MR-1", project: "P", data: {} }, { app: "sanad", records: [], settings: null }, { records: [], company: "A" }]) assert.equal(sf(bad), null, JSON.stringify(bad));
});
