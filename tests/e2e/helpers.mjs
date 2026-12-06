// Shared helpers for the browser (Playwright + Microsoft Edge) end-to-end tests.
import { chromium } from "playwright-core";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const APP = process.env.SANAD_APP ? path.resolve(process.env.SANAD_APP) : path.join(ROOT, "dist", "sanad.html");   // SANAD_APP lets a test run against another build (e.g. a deliberately broken copy)
export const APP_URL = pathToFileURL(APP).href;
export const SHOTS = path.join(ROOT, "tests", "e2e", ".shots");

let _browser = null;
export async function browser() {
  if (!_browser) _browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "msedge", headless: true });
  return _browser;
}
export async function closeBrowser() { if (_browser) { await _browser.close(); _browser = null; } }

/**
 * Open the app in a fresh, isolated browser profile.
 * opts: { lang, width, height, touch, skipSetup (default true), storageState }
 * Returns { page, ctx, errors } where `errors` collects console errors / page errors.
 */
export async function openApp(opts = {}) {
  const b = await browser();
  const ctx = await b.newContext({
    viewport: { width: opts.width || 1280, height: opts.height || 860 },
    locale: opts.lang === "en" ? "en-US" : "ar-SA",
    hasTouch: !!opts.touch, isMobile: !!opts.mobile,
    acceptDownloads: true, deviceScaleFactor: opts.dpr || 1,
    storageState: opts.storageState
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text()); });
  await page.goto(APP_URL);
  if (opts.skipSetup !== false) await skipSetup(page);
  return { page, ctx, errors };
}

/** Wait until the first-run wizard shows, then skip it; resolves when the app is interactive. */
export async function skipSetup(page) {
  await page.waitForFunction(() => window.__sanadReady || document.querySelector("#dlgSetup[open]"), null, { timeout: 15000 });
  if (await page.locator("#dlgSetup[open]").count()) await page.click("#wSkip");
  await page.waitForFunction(() => window.__sanadReady === true, null, { timeout: 15000 });
}

export async function shot(page, name) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const f = path.join(SHOTS, name + ".png"); await page.screenshot({ path: f }); return f;
}

/** Type into a contenteditable field of the open document (fires the real input events). */
export async function fill(page, key, text) {
  const el = page.locator(`#pages [data-k="${key}"]`).first();
  await el.scrollIntoViewIfNeeded(); await el.click();
  await page.keyboard.press("Control+A"); await page.keyboard.insertText(text);
}
export const dataOf = page => page.evaluate(() => JSON.parse(JSON.stringify(cur.data)));
/** On phones and tablets the form list is a drawer: open it first, exactly as a person would. */
export async function openDrawer(page) {
  if (await page.locator("#btnMenu").isVisible() && !(await page.locator(".side.open").count())) {
    await page.click("#btnMenu");
    await page.waitForFunction(() => { const r = document.querySelector(".side").getBoundingClientRect(); return r.left >= -1 && r.right <= window.innerWidth + 1; }, null, { polling: 50 });
  }
}
export async function openForm(page, id) { await openDrawer(page); await page.click(`.nav button[data-form="${id}"]`); await page.waitForSelector("#pages .sheet"); }
export const tmp = name => path.join(os.tmpdir(), name);

/* ---------- test data ---------- */
import zlib from "node:zlib";
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = buf => { let c = 0xFFFFFFFF; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const pngChunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
/** A real, valid PNG made in pure Node (a coloured gradient) — no image files needed in the repo. */
export function makePng(w = 64, h = 48, [r, g, b] = [200, 80, 40]) {
  const stride = w * 3 + 1, raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * stride + 1 + x * 3; raw[o] = (r + x * 3) & 255; raw[o + 1] = (g + y * 3) & 255; raw[o + 2] = b; }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk("IHDR", ihdr), pngChunk("IDAT", zlib.deflateSync(raw)), pngChunk("IEND", Buffer.alloc(0))]);
}
export const pngFile = (name, i = 0) => ({ name, mimeType: "image/png", buffer: makePng(120 + i, 90, [(i * 37) & 255, 90, 160]) });

/** Run `trigger()` and capture the file the page downloads. */
export async function grabDownload(page, trigger) {
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 90000 }), trigger()]);
  const p = path.join(os.tmpdir(), `sanad-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${dl.suggestedFilename()}`);
  await dl.saveAs(p);
  return { name: dl.suggestedFilename(), path: p, buf: fs.readFileSync(p) };
}
/** Export the open document through the real UI (toolbar → format → "Download" in the ready dialog). */
export async function exportFile(page, fmt) {
  await page.click("#btnExport");
  return grabDownload(page, async () => {
    await page.click(`#dlgExp [data-fmt="${fmt}"]`);
    await page.waitForSelector("#dlgReady[open]", { timeout: 90000 });
    await page.click("#btnDl");
  });
}
/** Save the open document and wait for the "saved" state. */
export async function saveDoc(page) {
  await page.click("#btnSave");
  await page.waitForFunction(() => document.querySelector("#state")?.classList.contains("ok") && !dirty, null, { timeout: 15000 });
}
/** Fill the fields of the currently open form from a { key: text } map. */
export async function fillAll(page, map) { for (const [k, v] of Object.entries(map)) await fill(page, k, v); }
/** Remove a dialog the app left open (messages are modal and queue). */
export async function dismiss(page, button = "#msgOk") { await page.waitForSelector("#dlgMsg[open]"); await page.click(button); }
export const sheets = page => page.locator("#pages .sheet").count();

/* ---------- one realistic, minimal document per form (shared by the form, export and backup tests) ---------- */
export const Y = new Date().getFullYear();
export const IBAN = "SA0380000000608010167519";

export const SAMPLE = {
  MR: { project: "Tower A", location: "Block 1", requester: "Sara", "items.0.item": "Rebar 12mm", "items.0.qty": "40", "items.0.unit": "ton" },
  PO: { project: "Tower A", supplier: "ACME Steel", "items.0.item": "Rebar", "items.0.qty": "4", "items.0.price": "25" },
  GRN: { project: "Tower A", supplier: "ACME Steel", po: `PO-${Y}-0001`, "items.0.item": "Rebar", "items.0.qrec": "5" },
  AUT: { project: "Tower A", prepared: "Omar" },
  HND: { project: "Tower A", giver: "Khalid", taker: "Noura", purpose: "Site tools", "items.0.desc": "Drill", "items.0.qty": "2" },
  PAY: { project: "Tower A", invoice: "INV-9", beneficiary: "ACME Steel", bank: "Bank X", iban: IBAN, "items.0.desc": "Steel", "items.0.qty": "1", "items.0.price": "115" },
  SVR: { project: "Tower A", location: "Block 1", subject: "Slab pour", submitted: "Omar", "findings.0.area": "Slab", "findings.0.observation": "Crack at gridline 4", "findings.0.action": "Repair", introduction: "Routine visit" }
};
