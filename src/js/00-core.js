/* ============================================================================
 * Core helpers. Everything in this file is side-effect free at load time, so
 * the unit tests can run it in plain Node (no DOM required).
 * ========================================================================== */
"use strict";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** localStorage wrapper that never throws. `set` returns false on failure. */
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { LS.lastError = e; return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
  lastError: null
};

/* ---------- dates (local time, not UTC) ---------- */
const pad2 = n => String(n).padStart(2, "0");
/** Local calendar date as YYYY-MM-DD (the old build used UTC, which is wrong near midnight in UTC+3). */
const today = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const nowISO = () => new Date().toISOString();
const uid = (p = "r") => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- numbers ---------- */
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩", FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
/** Normalise Arabic-Indic / Persian digits and separators to plain ASCII. */
function normDigits(s) {
  return String(s ?? "")
    .replace(/[٠-٩]/g, d => AR_DIGITS.indexOf(d))
    .replace(/[۰-۹]/g, d => FA_DIGITS.indexOf(d))
    .replace(/٫/g, ".").replace(/[٬،,\s]/g, "");
}
function num(v) { const n = parseFloat(normDigits(v)); return Number.isFinite(n) ? n : 0; }
const round2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
const money = n => n ? n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "";
/** A numeric value, or null when the text has no digits (used by the Excel exporter). */
const asNum = v => { const n = num(v); return v !== "" && v != null && /\d/.test(String(v)) ? n : null; };

/* ---------- Arabic amount in words (tafqit) ---------- */
const ONES = ["", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة", "عشرة", "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر", "ستة عشر", "سبعة عشر", "ثمانية عشر", "تسعة عشر"];
const TENS = ["", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];
const HUND = ["", "مائة", "مائتان", "ثلاثمائة", "أربعمائة", "خمسمائة", "ستمائة", "سبعمائة", "ثمانمائة", "تسعمائة"];
function u1000(n) {
  const h = Math.floor(n / 100), r = n % 100, p = [];
  if (h) p.push(HUND[h]);
  if (r) { if (r < 20) p.push(ONES[r]); else p.push((r % 10 ? ONES[r % 10] + " و" : "") + TENS[Math.floor(r / 10)]); }
  return p.join(" و");
}
function scaleAr(n, one, two, few, many) {
  if (n === 1) return one; if (n === 2) return two;
  const r = n % 100; return (n === 200 ? "مائتا" : u1000(n)) + " " + ((r >= 3 && r <= 10) ? few : many);
}
function words(n) {
  if (n === 0) return "صفر";
  const parts = [], b = Math.floor(n / 1e9), m = Math.floor(n / 1e6) % 1000, t = Math.floor(n / 1000) % 1000, r = n % 1000;
  if (b) parts.push(scaleAr(b, "مليار", "ملياران", "مليارات", "مليار"));
  if (m) parts.push(scaleAr(m, "مليون", "مليونان", "ملايين", "مليون"));
  if (t) parts.push(scaleAr(t, "ألف", "ألفان", "آلاف", "ألف"));
  if (r) parts.push(u1000(r));
  return parts.join(" و");
}
/** Counted noun for riyals >= 3: 3..10 take the plural ("ثلاثة ريالات"); a dual number right before the noun loses its nun ("مائتا ريال"). */
function riyalPhrase(sr) {
  const w = words(sr), r = sr % 100;
  if (r >= 3 && r <= 10) return w + " ريالات سعودية";
  return w.replace(/(مائتان|ألفان|مليونان|ملياران)$/, m => m.slice(0, -2) + "ا") + " ريال سعودي";
}
function tafqit(v) {
  const total = Math.round(v * 100); if (!total) return "";
  const sr = Math.floor(total / 100), h = total % 100;
  let s = "فقط " + (sr === 1 ? "ريال سعودي واحد" : sr === 2 ? "ريالان سعوديان" : sr ? riyalPhrase(sr) : "");
  if (h) s += (sr ? " و" : "") + (h === 1 ? "هللة واحدة" : h === 2 ? "هللتان" : words(h) + (h <= 10 ? " هللات" : " هللة"));
  return s + " لا غير";
}

/* ---------- English amount in words ---------- */
const EN_ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const EN_TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function enU1000(n) {
  const h = Math.floor(n / 100), r = n % 100, p = [];
  if (h) p.push(EN_ONES[h] + " Hundred");
  if (r) p.push(r < 20 ? EN_ONES[r] : EN_TENS[Math.floor(r / 10)] + (r % 10 ? "-" + EN_ONES[r % 10] : ""));
  return p.join(" ");
}
function wordsEn(n) {
  if (n === 0) return "Zero";
  const parts = [], b = Math.floor(n / 1e9), m = Math.floor(n / 1e6) % 1000, t = Math.floor(n / 1000) % 1000, r = n % 1000;
  if (b) parts.push(enU1000(b) + " Billion");
  if (m) parts.push(enU1000(m) + " Million");
  if (t) parts.push(enU1000(t) + " Thousand");
  if (r) parts.push(enU1000(r));
  return parts.join(" ");
}
function tafqitEn(v) {
  const total = Math.round(v * 100); if (!total) return "";
  const sr = Math.floor(total / 100), h = total % 100;
  let s = sr ? "Saudi Riyals " + wordsEn(sr) : "";
  if (h) s += (sr ? " and " : "Saudi Riyals ") + wordsEn(h) + (h === 1 ? " Halala" : " Halalas");
  return s + " Only";
}
/** Amount in words according to the `wordsLang` setting: "ar" | "en" | "both". */
function amountWords(v, lang) {
  const a = tafqit(v); if (!a) return "";
  if (lang === "en") return tafqitEn(v);
  if (lang === "both") return a + " — " + tafqitEn(v);
  return a;
}

/* ---------- IBAN (Saudi) ---------- */
function normalizeIban(v) {
  const raw = String(v || "").replace(/\s+/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return ("SA" + raw.replace(/^SA/, "")).slice(0, 24);
}
/** ISO 13616 mod-97 check. */
function ibanChecksumOk(iban) {
  const s = String(iban || "").replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  const re = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of re) {
    const v = ch >= "A" ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of v) rem = (rem * 10 + +d) % 97;
  }
  return rem === 1;
}
const ibanValid = v => /^SA\d{22}$/.test(normalizeIban(v)) && ibanChecksumOk(normalizeIban(v));

/* ---------- misc ---------- */
const debounce = (fn, ms) => { let t; const f = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; f.flush = (...a) => { clearTimeout(t); fn(...a); }; f.cancel = () => clearTimeout(t); return f; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const deepClone = o => JSON.parse(JSON.stringify(o));
const safeName = s => String(s).replace(/[\\/:*?"<>|]/g, "_").trim();

/** Merge `b` over `a` (plain objects only; arrays and primitives replace). */
function deepMerge(a, b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) return b === undefined ? a : b;
  const o = Array.isArray(a) ? a.slice() : { ...a };
  for (const k of Object.keys(b)) { if (k === "__proto__" || k === "constructor" || k === "prototype") continue; o[k] = (a && typeof a[k] === "object" && !Array.isArray(a[k]) && a[k] !== null) ? deepMerge(a[k], b[k]) : b[k]; }
  return o;
}

/** Incremental non-cryptographic hash (cyrb53) — detects corrupted/truncated backups. */
class Hasher {
  constructor(seed = 0) { this.h1 = 0xdeadbeef ^ seed; this.h2 = 0x41c6ce57 ^ seed; }
  update(str) {
    let { h1, h2 } = this;
    for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    this.h1 = h1; this.h2 = h2; return this;
  }
  digest() {
    let h1 = this.h1, h2 = this.h2;
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507); h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507); h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
  }
}
const hashText = s => new Hasher().update(s).digest();

/** CSV cell with formula-injection protection (=,+,-,@ at the start). */
function csvCell(v) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
const csvRow = r => r.map(csvCell).join(",");

/** SQL string literal: single quotes doubled, NUL bytes dropped (PostgreSQL refuses them). Backslashes stay as they are (standard SQL, SQLite, PostgreSQL). */
const sqlStr = v => v == null ? "NULL" : "'" + String(v).replace(/\u0000/g, "").replace(/'/g, "''") + "'";
