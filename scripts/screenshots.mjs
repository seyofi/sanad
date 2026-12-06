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
// Invented, realistic visit notes (a long note is what makes the report flow onto several pages).
const SENT = {
  en: ["Formwork for the level 3 slab was inspected before the pour and matches the approved drawings.", "Reinforcement spacing was measured at several points and agrees with the schedule; two chairs were re-fixed during the visit.", "The supplier's delivery notes were checked against the purchase order and all three loads arrived inside the agreed window.", "Curing of the level 2 slab has started and the contractor will keep it wet for seven days.", "Scaffolding on the north elevation needs extra ties before anyone works at height.", "Waste skips are blocking the access road at the east gate and should be moved before the next delivery.", "Temporary power to the site office was tested and the earth-leakage trip works as expected.", "Safety signage at the lifting zone is faded and will be replaced this week."],
  ar: ["تم فحص شدّات بلاطة الدور الثالث قبل الصب وهي مطابقة للمخططات المعتمدة.", "قيس تباعد حديد التسليح في عدة نقاط وهو مطابق للجدول، وأُعيد تثبيت كرسيين أثناء الزيارة.", "روجعت إشعارات التسليم لدى المورّد مع أمر الشراء ووصلت الشحنات الثلاث ضمن الموعد المتفق عليه.", "بدأت معالجة بلاطة الدور الثاني وسيُبقيها المقاول رطبة لمدة سبعة أيام.", "تحتاج السقالات في الواجهة الشمالية إلى روابط إضافية قبل العمل على ارتفاع.", "تسدّ حاويات المخلفات الطريق المؤدي إلى البوابة الشرقية ويجب نقلها قبل التسليم القادم.", "جرى اختبار الكهرباء المؤقتة لمكتب الموقع وعمل قاطع التسرّب الأرضي كما ينبغي.", "لافتات السلامة عند منطقة الرفع باهتة وستُستبدل هذا الأسبوع."]
};
const noteFor = lang => Array.from({ length: 34 }, (_, i) => `${i + 1}. ` + [SENT[lang][(i * 2) % 8], SENT[lang][(i * 2 + 3) % 8]].join(" ")).join("\n");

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
  await page.evaluate(async note => { cur.data.introduction = note; setDirty(true); await layoutForm(true); fit(); }, noteFor(lang));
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
