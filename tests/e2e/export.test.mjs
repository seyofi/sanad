// Exports: PDF (one A4 page per sheet), Word and Excel (real editable files with the data, formulas, photos and logo).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { unzipSync, strFromU8 } from "fflate";
import { openApp, closeBrowser, openForm, fillAll, dataOf, exportFile, makePng, pngFile, SAMPLE } from "./helpers.mjs";

after(closeBrowser);

/* ---------- inspection helpers ---------- */
const unzip = buf => unzipSync(new Uint8Array(buf));
const decode = s => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
/** All the text of an OOXML part, tags removed. */
const xmlText = xml => decode(xml.replace(/<w:br\b[^>]*\/>/g, "\n").replace(/<[^>]+>/g, ""));
const docxText = z => xmlText(strFromU8(z["word/document.xml"]));
const xlsxText = z => {
  let out = z["xl/sharedStrings.xml"] ? xmlText(strFromU8(z["xl/sharedStrings.xml"])) : "";
  for (const n of Object.keys(z)) if (/^xl\/worksheets\/sheet\d+\.xml$/.test(n)) out += "\n" + xmlText(strFromU8(z[n]));
  return out;
};
const names = (z, re) => Object.keys(z).filter(n => re.test(n) && !n.endsWith("/"));
const pdfPages = buf => (buf.toString("latin1").match(/\/Type\s*\/Page(?![\w])/g) || []).length;
const sheetCount = page => page.locator("#pages .sheet").count();

const para = i => `Paragraph ${i}: ` + Array.from({ length: 30 }, (_, j) => `word${j}`).join(" ");
const LONG = Array.from({ length: 40 }, (_, i) => (i % 6 === 5 ? "" : para(i))).join("\n").replace(/\s+$/, "");

/* ---------- every form in every format ---------- */
for (const id of Object.keys(SAMPLE)) {
  test(`${id}: PDF, Word and Excel are produced, valid, and contain what was typed`, async () => {
    const { page, ctx, errors } = await openApp();
    await openForm(page, id); await fillAll(page, SAMPLE[id]);
    const data = await dataOf(page), sheets = await sheetCount(page);
    const title = await page.evaluate(id => FORMS[id].ar, id), no = data.no || "";   // forms without a number are named after their title
    const stem = no || title;
    const typed = Object.entries(SAMPLE[id]).filter(([k, v]) => isNaN(+v) && !/^[A-Z]{2}\d/.test(v) && k !== "no").map(([, v]) => v);
    assert.ok(typed.length >= 2, "the sample has text values to look for");

    const pdf = await exportFile(page, "pdf");
    assert.ok(pdf.name.endsWith(".pdf") && pdf.name.includes(stem), `PDF name carries the document number (or the form title): ${pdf.name}`);
    assert.equal(pdf.buf.subarray(0, 5).toString("latin1"), "%PDF-");
    assert.ok(pdf.buf.length > 20000, "PDF is not empty");
    assert.equal(pdfPages(pdf.buf), sheets, `PDF has one page per sheet (${sheets})`);

    const wd = await exportFile(page, "docx");
    assert.ok(wd.name.endsWith(".docx") && wd.name.includes(stem), wd.name);
    const wz = unzip(wd.buf), wt = docxText(wz);
    assert.ok(wz["word/document.xml"] && wz["[Content_Types].xml"], "a real .docx package");
    for (const v of typed) assert.ok(wt.includes(v), `Word contains "${v}"`);
    assert.ok(wt.includes(stem === title ? title : no), "Word contains the document number / title");

    const xl = await exportFile(page, "xlsx");
    assert.ok(xl.name.endsWith(".xlsx") && xl.name.includes(stem), xl.name);
    const xz = unzip(xl.buf), xt = xlsxText(xz);
    assert.ok(xz["xl/workbook.xml"] && xz["[Content_Types].xml"], "a real .xlsx package");
    for (const v of typed) assert.ok(xt.includes(v), `Excel contains "${v}"`);
    assert.ok(xt.includes(stem === title ? title : no), "Excel contains the document number / title");

    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

test("Excel keeps live formulas for line totals, subtotal, VAT and grand total", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "PO"); await fillAll(page, SAMPLE.PO);
  const z = unzip((await exportFile(page, "xlsx")).buf);
  const sheet = strFromU8(z["xl/worksheets/sheet1.xml"]);
  const formulas = sheet.match(/<f>[^<]+<\/f>/g) || [];
  assert.ok(formulas.length >= 3, `formulas present: ${formulas.join(" ")}`);
  assert.ok(formulas.some(f => /SUM|\*/.test(f)), "a sum or a product formula");
  const cached = [...sheet.matchAll(/<f>[^<]*<\/f><v>([^<]*)<\/v>/g)].map(m => +m[1]);
  assert.ok(cached.includes(100) && cached.includes(115), `cached results include the line total 100 and the grand total 115: ${cached}`);
  await ctx.close();
});

test("exports include the unsaved text of an open document and the Arabic title of the form", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "AUT"); await fillAll(page, { project: "مشروع البرج", prepared: "عمر" });
  const wt = docxText(unzip((await exportFile(page, "docx")).buf));
  assert.ok(wt.includes("مشروع البرج") && wt.includes("عمر"), "Arabic values survive in Word");
  assert.ok(wt.includes(await page.evaluate(() => FORMS.AUT.ar)), "the form title is in the file");
  const xt = xlsxText(unzip((await exportFile(page, "xlsx")).buf));
  assert.ok(xt.includes("مشروع البرج") && xt.includes("عمر"), "Arabic values survive in Excel");
  assert.equal(await page.evaluate(() => dirty), true, "exporting does not save or change the document");
  await ctx.close();
});

/* ---------- the long site-visit report ---------- */
async function longReport(page) {
  await openForm(page, "SVR");
  await fillAll(page, { project: "Tower A", location: "Block 1", subject: "Slab pour", submitted: "Omar" });
  await page.evaluate(async ({ LONG }) => {
    cur.data.introduction = LONG;
    for (let i = 0; i < 24; i++) { cur.data[`findings.${i}.area`] = `Area ${i + 1}`; cur.data[`findings.${i}.observation`] = `Observation ${i + 1}`; cur.data[`findings.${i}.action`] = `Action ${i + 1}`; cur.data[`findings.${i}.owner`] = "Eng"; }
    setDirty(true); await layoutForm(true); fit();
  }, { LONG });
  await page.setInputFiles("#photoFile", Array.from({ length: 5 }, (_, i) => pngFile(`site-${i + 1}.png`, i)));
  await page.waitForFunction(() => document.querySelectorAll("#pages .photo-card").length === 5, null, { timeout: 30000, polling: 100 });
}

test("a long site-visit report: PDF has one page per sheet; Word and Excel hold every paragraph, every row and every photo", async () => {
  const { page, ctx, errors } = await openApp();
  await longReport(page);
  const sheets = await sheetCount(page);
  assert.ok(sheets >= 4, `a multi-sheet report (${sheets})`);
  const pdf = await exportFile(page, "pdf");
  assert.equal(pdfPages(pdf.buf), sheets, "one PDF page per sheet");

  const needles = LONG.split("\n").filter(Boolean).map(l => l.slice(0, 40));
  const wz = unzip((await exportFile(page, "docx")).buf), wt = docxText(wz);
  for (const n of needles) assert.ok(wt.includes(n), `Word has "${n}"`);
  for (let i = 1; i <= 24; i++) assert.ok(wt.includes(`Observation ${i}`), `Word has finding ${i}`);
  assert.equal(names(wz, /^word\/media\/.+\.(jpe?g|png)$/i).length, 5, "all five photos are embedded in Word");
  assert.ok(wt.includes("site-1") || /Photo|صور/.test(wt), "the photos section is labelled");

  const xz = unzip((await exportFile(page, "xlsx")).buf), xt = xlsxText(xz);
  for (const n of needles) assert.ok(xt.includes(n), `Excel has "${n}"`);
  for (let i = 1; i <= 24; i++) assert.ok(xt.includes(`Observation ${i}`), `Excel has finding ${i}`);
  assert.equal(names(xz, /^xl\/media\/.+/).length, 5, "all five photos are embedded in Excel");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the company logo is embedded in Word, Excel and shows on the PDF sheets", async () => {
  const { page, ctx } = await openApp();
  await page.click("#btnSet");
  await page.setInputFiles("#sLogoFile", { name: "logo.png", mimeType: "image/png", buffer: makePng(120, 60, [30, 90, 200]) });
  await page.waitForFunction(() => !document.querySelector("#sLogoPrev").hidden);
  await page.click("#saveSet");
  await openForm(page, "MR"); await fillAll(page, SAMPLE.MR);
  assert.ok(await page.locator("#pages .sheet img").count() >= 1, "the logo is on the sheet");
  assert.equal(names(unzip((await exportFile(page, "docx")).buf), /^word\/media\//).length, 1, "logo in Word");
  assert.equal(names(unzip((await exportFile(page, "xlsx")).buf), /^xl\/media\//).length, 1, "logo in Excel");
  await ctx.close();
});

test("with no logo set, Word and Excel contain no pictures", async () => {
  const { page, ctx } = await openApp();
  await openForm(page, "MR"); await fillAll(page, SAMPLE.MR);
  assert.equal(names(unzip((await exportFile(page, "docx")).buf), /^word\/media\//).length, 0);
  assert.equal(names(unzip((await exportFile(page, "xlsx")).buf), /^xl\/media\//).length, 0);
  await ctx.close();
});

test("exporting with nothing open asks to open a form first instead of failing silently", async () => {
  const { page, ctx } = await openApp();
  await page.click("#btnExport");
  assert.equal(await page.locator("#dlgExp[open]").count(), 0, "no export dialog without a document");
  await ctx.close();
});
