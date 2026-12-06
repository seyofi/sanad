// Regenerates the README screenshots in docs/img/ from the real, built application (dist/sanad.html).
//   npm run build && npm run screenshots
// Only invented sample data is typed in; nothing private can end up in these images.
import fs from "node:fs";
import path from "node:path";
import { openApp, closeBrowser, openForm, fillAll, saveDoc, ROOT } from "../tests/e2e/helpers.mjs";

const OUT = path.join(ROOT, "docs", "img");
fs.mkdirSync(OUT, { recursive: true });
const out = name => path.join(OUT, name + ".png");

const top = page => page.evaluate(() => { scrollTo(0, 0); for (const e of document.querySelectorAll("*")) if (e.scrollTop) e.scrollTop = 0; });
const word = i => `word${i}`;
const NOTE = Array.from({ length: 34 }, (_, i) => `Visit note ${i + 1}: ` + Array.from({ length: 34 }, (_, j) => word(j)).join(" ")).join("\n");

async function seed(page, lang, shoot) {
  const ar = lang === "ar";
  await openForm(page, "MR");
  await fillAll(page, { project: ar ? "برج العينة" : "Sample Tower", location: ar ? "المبنى أ" : "Block A", requester: ar ? "سارة" : "Sara", "items.0.item": ar ? "حديد تسليح 12 مم" : "Rebar 12 mm", "items.0.qty": "40", "items.0.unit": ar ? "طن" : "ton" });
  await saveDoc(page);
  await openForm(page, "PO");
  await fillAll(page, { project: ar ? "برج العينة" : "Sample Tower", supplier: ar ? "مورّد تجريبي" : "Sample Supplier Co.", "items.0.item": ar ? "حديد تسليح 12 مم" : "Rebar 12 mm", "items.0.qty": "40", "items.0.price": "2450" });
  await page.waitForTimeout(300); await top(page); await shoot("form");
  await saveDoc(page);
  await openForm(page, "SVR");
  await fillAll(page, { project: ar ? "برج العينة" : "Sample Tower", location: ar ? "المبنى أ" : "Block A", subject: ar ? "زيارة صب البلاطة" : "Slab pour visit", submitted: ar ? "عمر" : "Omar", "findings.0.area": ar ? "البلاطة" : "Slab", "findings.0.observation": ar ? "شرخ شعري عند المحور 4" : "Hairline crack at gridline 4", "findings.0.action": ar ? "إصلاح" : "Repair" });
  await page.evaluate(async note => { cur.data.introduction = note; setDirty(true); await layoutForm(true); fit(); }, NOTE);
  await saveDoc(page);
  await page.waitForTimeout(300); await top(page); await shoot("site-visit");
}

async function run() {
  for (const lang of ["ar", "en"]) {
    const { page, ctx, errors } = await openApp({ lang, width: 1360, height: 860 });
    await seed(page, lang, name => page.screenshot({ path: out(name + "-" + lang) }));
    await page.click("#btnDash"); await page.waitForSelector("#dashboard:not([hidden])");
    await page.waitForTimeout(400); await top(page); await page.screenshot({ path: out("dashboard-" + lang) });
    if (errors.length) console.warn(lang, "console problems:", errors);
    await ctx.close();
  }
  const phone = await openApp({ lang: "en", width: 390, height: 844, touch: true, mobile: true, dpr: 2 });
  await openForm(phone.page, "PO"); await phone.page.waitForTimeout(400); await top(phone.page);
  await phone.page.screenshot({ path: out("phone-en") });
  await phone.ctx.close();
}

try { await run(); console.log("wrote", fs.readdirSync(OUT).filter(f => f.endsWith(".png")).join(", ")); }
finally { await closeBrowser(); }
