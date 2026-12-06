/* ============================================================================
 * Export: PDF (one A4 page per sheet) · Word (.docx) · Excel (.xlsx)
 * Word and Excel are real, editable documents (not pictures): tables, totals
 * with live formulas, signature blocks and — new — the site photos.
 * ========================================================================== */
const C = { navy: "14233C", gray: "5D6B7C", line: "9AA5B1", head: "E6EBF1", soft: "F3F5F8" };
const MIME = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
const FMT_LABEL = { pdf: "PDF", docx: "Word", xlsx: "Excel" };
const boxChar = on => on ? "☑" : "☐";

function optText(opts, k, d, multi) { const v = d[k]; return opts.map(o => `${boxChar(multi ? Array.isArray(v) && v.includes(o[0]) : v === o[0])} ${o[1]} ${o[2]}`).join("     "); }
function fieldText(f, d) {
  if (f.opts) { let s = optText(f.opts, f.k, d); if (f.extra) s += "        " + f.extra.ar + " " + f.extra.en + "   " + optText(f.extra.opts, f.extra.k, d); return s; }
  if (f.period) return `من / From: ${d.pfrom || "………"}     إلى / To: ${d.pto || "………"}     ${boxChar(d.popen === "1")} حتى انتهاء الحاجة Until no longer needed`;
  if (f.iban) { const v = (d.iban || "SA").replace(/\s/g, ""); return v.replace(/(.{4})/g, "$1 ").trim(); }
  return d[f.k] || (f.ref ? numPrefix(f.ref) : "");
}
const cellText = (c, k, d) => c.opts ? optText(c.opts, k, d, c.multi) : (d[k] || "");
const fileBase = () => safeName(cur.data.no || FORMS[cur.form].ar + "_" + today());
const dataUrlBytes = u => { const b = atob(u.split(",")[1]); const a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };

/** The company logo as bytes + type ("png"|"jpg"), or null when none is set. */
async function logoForExport() {
  let u = settings.logo; if (!u || !isDataUrl(u)) return null;
  let m = /^data:image\/(png|jpe?g)/i.exec(u);
  if (!m) { // convert anything else (webp, gif, svg…) to PNG
    const [w, h] = await imageSize(u); if (!w) return null;
    const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); const im = new Image(); im.src = u; await im.decode(); g.drawImage(im, 0, 0);
    u = c.toDataURL("image/png"); m = ["", "png"];
  }
  const [w, h] = await imageSize(u);
  return { bytes: dataUrlBytes(u), type: /png/i.test(m[1]) ? "png" : "jpg", ext: /png/i.test(m[1]) ? "png" : "jpeg", dataUrl: u, w, h };
}

/** Make sure the on-screen sheets reflect the latest data before capturing/exporting. */
async function settleLayout() {
  document.activeElement && document.activeElement.blur && document.activeElement.blur();
  if (typeof sugClose === "function") sugClose();
  relayoutSoon.cancel(); await layoutForm(false); await new Promise(r => requestAnimationFrame(() => r()));
}

/* ---------- PDF ---------- */
async function makePDF() {
  const hi = settings.out.pdfq !== "normal";
  await settleLayout();
  const sheets = $$("#pages .sheet");
  const pdf = new jspdf.jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
  pdf.setProperties({ title: cur.data.no || FORMS[cur.form].ar, creator: t("app.name") });
  for (let i = 0; i < sheets.length; i++) {
    const canvas = await html2canvas(sheets[i], {
      scale: hi ? 2.6 : 1.7, backgroundColor: "#ffffff", windowWidth: 1400, useCORS: true, logging: false,
      onclone: doc => {
        const pg = doc.querySelector("#pages"), zw = doc.querySelector("#zw");
        zw.style.width = "auto"; zw.style.height = "auto"; pg.style.transform = "none"; pg.style.position = "static";
        doc.body.classList.add("capture");
        doc.querySelectorAll(".sheet").forEach(s => { s.style.boxShadow = "none"; });
      }
    });
    if (i) pdf.addPage();
    pdf.addImage(canvas.toDataURL("image/jpeg", hi ? .92 : .82), "JPEG", 0, 0, 210, 297, undefined, "FAST");
  }
  return pdf.output("blob");
}

/* ---------- Word ---------- */
async function makeDOCX() {
  await settleLayout();
  const D = docx, id = cur.form, F = FORMS[id], d = cur.data, W = 10206;
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, BorderStyle, AlignmentType, ImageRun, Footer, HeightRule, VerticalAlign, TableLayoutType, LineRuleType } = D;
  const SP = (tw = 70) => new Paragraph({ children: [], spacing: { before: 0, after: 0, line: tw, lineRule: LineRuleType.EXACT } });
  const FONT = { ascii: "Cairo", hAnsi: "Cairo", cs: "Cairo", eastAsia: "Cairo" };
  // multi-line aware runs ("\n" → line break)
  const runsAr = (text, o = {}) => String(text).split("\n").map((ln, i) => new TextRun({ text: ln, break: i ? 1 : 0, font: FONT, rightToLeft: true, size: o.size || 19, bold: o.bold, color: o.color }));
  const ar = (x, o = {}) => runsAr(x, o);
  const en = (x, o = {}) => new TextRun({ text: String(x), font: FONT, size: o.size || 14, bold: o.bold, color: o.color || C.gray });
  const flat = a => a.flat();
  const P = (c, o = {}) => new Paragraph({ children: flat([].concat(c)), bidirectional: !o.ltr, alignment: o.align || AlignmentType.START, spacing: { before: o.before || 0, after: o.after || 0 }, shading: o.shade ? { type: ShadingType.CLEAR, fill: o.shade, color: "auto" } : undefined, border: o.border });
  const bd = { style: BorderStyle.SINGLE, size: 4, color: C.line }, B = { top: bd, bottom: bd, left: bd, right: bd };
  const NO = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" }, NB = { top: NO, bottom: NO, left: NO, right: NO };
  const cell = (w, ch, o = {}) => new TableCell({ width: { size: w, type: WidthType.DXA }, columnSpan: o.span, borders: o.nb ? NB : B, verticalAlign: VerticalAlign.CENTER, shading: o.fill ? { type: ShadingType.CLEAR, fill: o.fill, color: "auto" } : undefined, margins: { top: 40, bottom: 40, left: 80, right: 80 }, children: ch });
  const tbl = (ws, rows) => new Table({ width: { size: ws.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: ws, visuallyRightToLeft: true, layout: TableLayoutType.FIXED, rows });
  const labc = (a, e, w, o = {}) => cell(w, [P([ar(a, { bold: true, size: 18, color: C.navy }), en("  " + e, { size: 12 })])], { fill: C.soft, ...o });
  const val = (w, txt, o = {}) => { const isL = o.ltr || /^[A-Z]{2,}[-\d]/.test(txt); return cell(w, [isL ? P([en(txt, { size: 18, bold: true, color: C.navy })], { ltr: true, align: o.center ? AlignmentType.CENTER : AlignmentType.LEFT }) : P([ar(txt, { size: 18 })], { align: o.center ? AlignmentType.CENTER : AlignmentType.START })], o); };
  const mm = x => Math.round(x * 56.7);
  const kids = [];
  const logo = await logoForExport();
  const hw = [3300, 3606, 3300];
  const lh = 76, lwid = logo ? Math.round(logo.w * lh / logo.h) : 0;
  kids.push(tbl(hw, [new TableRow({ children: [
    cell(hw[0], [logo ? new Paragraph({ bidirectional: true, children: [new ImageRun({ type: logo.type, data: logo.bytes, transformation: { width: lwid, height: lh } })] }) : P([ar("")])], { nb: true }),
    cell(hw[1], [P([ar(F.ar, { bold: true, size: 40, color: C.navy })], { align: AlignmentType.CENTER }), P([en(F.en, { bold: true, size: 20 })], { ltr: true, align: AlignmentType.CENTER })], { nb: true }),
    cell(hw[2], [P([ar("")])], { nb: true })] })]));
  kids.push(new Paragraph({ children: [], spacing: { after: 140, line: 60, lineRule: LineRuleType.EXACT }, border: { bottom: { style: BorderStyle.SINGLE, size: 14, color: C.navy, space: 1 } } }));
  for (const b of F.blocks) {
    if (b.t === "fields") {
      const lw = 2200, vw = (W - 2 * lw) / 2;
      kids.push(tbl([lw, vw, lw, vw], b.rows.map(row => new TableRow({ cantSplit: true, height: { value: mm(row[0].h || 9.2), rule: HeightRule.ATLEAST },
        children: row.length === 1 ? [labc(row[0].ar, row[0].en, lw), val(W - lw, fieldText(row[0], d), { span: 3, ltr: row[0].ltr || row[0].iban })]
          : row.flatMap(f => [labc(f.ar, f.en, lw), val(vw, fieldText(f, d), { ltr: f.ltr, center: f.center })]) }))));
      kids.push(SP());
    } else if (b.t === "bar") kids.push(P([ar(b.ar + "  ", { bold: true, size: 21, color: C.navy }), en("/ " + b.en, { size: 14, bold: true })], { shade: C.head, before: 80, after: 40 }));
    else if (b.t === "gap") kids.push(SP(Math.max(70, mm(b.h))));
    else if (b.t === "note") kids.push(P([ar(b.ar, { size: 14, color: C.gray }), en("  " + b.en, { size: 12 })], { before: 40 }));
    else if (b.t === "statement") {
      kids.push(P([ar(b.ar[0], { bold: true, size: 16, color: C.navy }), ar(b.ar[1], { size: 16 })], { shade: C.soft, before: 80 }));
      kids.push(P([en(b.en[0], { bold: true, size: 13, color: C.navy }), en(b.en[1], { size: 13 })], { ltr: true, shade: C.soft, after: 40 }));
    } else if (b.t === "table") {
      const tot = 100 - b.cols.reduce((a, c) => a + c.w, 0); let ws = [tot, ...b.cols.map(c => c.w)].map(p => Math.round(p / 100 * W)); ws[ws.length - 1] += W - ws.reduce((a, x) => a + x, 0);
      const rows = [new TableRow({ tableHeader: true, cantSplit: true, children: [cell(ws[0], [P([ar("م", { bold: true, size: 16, color: C.navy })], { align: AlignmentType.CENTER }), P([en("#", { size: 12 })], { ltr: true, align: AlignmentType.CENTER })], { fill: C.head }),
        ...b.cols.map((c, i) => cell(ws[i + 1], [P([ar(c.ar, { bold: true, size: 16, color: C.navy })], { align: AlignmentType.CENTER }), P([en(c.en, { size: 12 })], { ltr: true, align: AlignmentType.CENTER })], { fill: C.head }))] })];
      const n = rowsFor(b, d);
      for (let r = 0; r < n; r++) rows.push(new TableRow({ cantSplit: true, height: { value: mm(b.h), rule: HeightRule.ATLEAST }, children: [
        cell(ws[0], [P([en(String(r + 1), { bold: true, size: 16, color: C.navy })], { ltr: true, align: AlignmentType.CENTER })]),
        ...b.cols.map((c, i) => {
          const k = `${b.k}.${r}.${c.k}`;
          if (c.fixedcol) { const fx = b.fixed[r]; return cell(ws[i + 1], [P([ar(fx[0], { bold: true, size: 17, color: C.navy })]), P([en(fx[1], { size: 12 })], { ltr: true, align: AlignmentType.RIGHT })], { fill: C.soft }); }
          const txt = cellText(c, k, d);
          return c.opts ? cell(ws[i + 1], [P([ar(txt, { size: 15 })], { align: AlignmentType.CENTER })]) : val(ws[i + 1], txt, { center: c.num || c.calc, ltr: c.num || c.calc });
        })] }));
      if (b.total) { const span = ws.slice(0, -1).reduce((a, x) => a + x, 0); rows.push(new TableRow({ cantSplit: true, height: { value: mm(b.h), rule: HeightRule.ATLEAST }, children: [cell(span, [P([ar(b.total.ar + "   ", { bold: true, size: 18, color: C.navy }), en(b.total.en, { size: 13, bold: true })])], { span: b.cols.length, fill: C.head }), val(ws[ws.length - 1], d[b.total.k] || "", { center: true, ltr: true, fill: C.soft })] })); }
      kids.push(tbl(ws, rows)); kids.push(SP());
    } else if (b.t === "photos") {
      const photos = cur.photos || []; if (!photos.length) continue;
      kids.push(P([ar(b.bar.ar + "  ", { bold: true, size: 21, color: C.navy }), en("/ " + b.bar.en, { size: 14, bold: true })], { shade: C.head, before: 80, after: 40 }));
      const cw = Math.floor(W / PHOTOS_PER_ROW), ws = Array(PHOTOS_PER_ROW).fill(cw); ws[0] += W - cw * PHOTOS_PER_ROW; const rows = [];
      for (let i = 0; i < photos.length; i += PHOTOS_PER_ROW) {
        const cells = [];
        for (let j = 0; j < PHOTOS_PER_ROW; j++) {
          const p = photos[i + j];
          if (!p) { cells.push(cell(ws[j], [P([ar("")])])); continue; }
          const maxW = 215, maxH = 165, k = Math.min(maxW / p.w, maxH / p.h), iw = Math.max(20, Math.round(p.w * k)), ih = Math.max(20, Math.round(p.h * k));
          const bytes = new Uint8Array(await p.blob.arrayBuffer());
          const cap = String(d["pcap." + p.id] || "").trim();
          cells.push(cell(ws[j], [new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: "jpg", data: bytes, transformation: { width: iw, height: ih } })] }), P([en(`${i + j + 1}`, { size: 14, bold: true, color: C.navy }), ...(cap ? [ar("  " + cap, { size: 15 })] : [])], { align: AlignmentType.CENTER })]));
        }
        rows.push(new TableRow({ cantSplit: true, children: cells }));
      }
      kids.push(tbl(ws, rows)); kids.push(SP());
    } else if (b.t === "sig") {
      const roles = rolesFor(id, b.roles), n = roles.length, lw = 1600, rw = Math.floor((W - lw) / n), ws = [lw, ...roles.map(() => rw)]; ws[n] += W - ws.reduce((a, x) => a + x, 0);
      kids.push(tbl(ws, [new TableRow({ cantSplit: true, children: [cell(ws[0], [P([ar("")])], { fill: C.head }), ...roles.map((r, i) => cell(ws[i + 1], [P([ar(r[0], { bold: true, size: 16, color: C.navy })], { align: AlignmentType.CENTER }), P([en(r[1], { size: 12 })], { ltr: true, align: AlignmentType.CENTER })], { fill: C.head }))] }),
        ...b.rows.map(rk => new TableRow({ cantSplit: true, height: { value: mm(SIG_ROWS[rk][2]), rule: HeightRule.ATLEAST }, children: [labc(SIG_ROWS[rk][0], SIG_ROWS[rk][1], ws[0]), ...roles.map((_, i) => val(ws[i + 1], rk === "sign" ? "" : (d[`sig.${i}.${rk}`] || ""), { center: true }))] }))]));
    }
  }
  const footKids = [ar(settings.footer || "", { size: 14, color: C.gray })];
  if (D.PageNumber) footKids.push(new TextRun({ children: ["   Page ", D.PageNumber.CURRENT, " / ", D.PageNumber.TOTAL_PAGES], font: FONT, size: 14, color: C.gray }));
  const doc = new Document({ title: F.ar, creator: t("app.name"), styles: { default: { document: { run: { font: FONT, size: 19 } } } }, sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 500, bottom: 700, left: 850, right: 850, footer: 300 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, bidirectional: true, children: footKids })] }) }, children: kids }] });
  return Packer.toBlob(doc);
}

/* ---------- Excel ---------- */
async function makeXLSX() {
  await settleLayout();
  const id = cur.form, F = FORMS[id], d = cur.data, N = 24;
  const wb = new ExcelJS.Workbook(); wb.creator = t("app.name");
  const ws = wb.addWorksheet((d.no || F.ar).slice(0, 31).replace(/[\\/?*[\]:]/g, "_"), { views: [{ rightToLeft: true, showGridLines: false }],
    pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: F.paginate ? 0 : 1, horizontalCentered: true, margins: { left: .35, right: .35, top: .4, bottom: .4, header: .2, footer: .2 } } });
  ws.columns = Array.from({ length: N }, () => ({ width: 4.1 }));
  const thin = { style: "thin", color: { argb: "FF" + C.line } }, BR = { top: thin, left: thin, bottom: thin, right: thin };
  const font = (o = {}) => ({ name: "Cairo", size: o.size || 10, bold: !!o.bold, color: { argb: "FF" + (o.color || "000000") } });
  const fill = c => ({ type: "pattern", pattern: "solid", fgColor: { argb: "FF" + c } });
  const addr = {}; let row = 1;
  const colL = i => { let s = "", n = i; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  function put(r, c1, c2, v, o = {}) {
    const a = colL(c1) + r, b = colL(c2) + r; if (c2 > c1) ws.mergeCells(`${a}:${b}`);
    const cl = ws.getCell(a); cl.value = v; cl.font = font(o);
    cl.alignment = { horizontal: o.h || "right", vertical: o.v || "middle", wrapText: true, readingOrder: o.ltr ? "ltr" : "rtl" };
    if (o.fmt) cl.numFmt = o.fmt;
    for (let c = c1; c <= c2; c++) { const x = ws.getCell(colL(c) + r); if (!o.nb) x.border = BR; if (o.fill) x.fill = fill(o.fill); }
    return cl;
  }
  const spans = pcts => { const s = pcts.map(p => Math.max(1, Math.round(p / 100 * N))); let diff = N - s.reduce((a, b) => a + b, 0); while (diff !== 0) { const i = s.indexOf(Math.max(...s)); s[i] += diff > 0 ? 1 : -1; diff += diff > 0 ? -1 : 1; } return s; };
  const ht = (r, m) => ws.getRow(r).height = Math.max(15, m * 2.83);
  const labTxt = (a, e) => ({ richText: [{ text: a + "\n", font: font({ bold: true, color: C.navy, size: 9.5 }) }, { text: e, font: font({ color: C.gray, size: 6.5 }) }] });
  const logo = await logoForExport();
  if (logo) { const img = wb.addImage({ base64: logo.dataUrl, extension: logo.ext }); ws.addImage(img, { tl: { col: 0.3, row: 0.2 }, ext: { width: Math.round(logo.w * 80 / logo.h), height: 80 } }); }
  put(1, 8, 17, F.ar, { bold: true, size: 20, color: C.navy, h: "center", nb: true }); put(2, 8, 17, F.en, { size: 11, color: C.gray, h: "center", nb: true, ltr: true });
  ht(1, 10); ht(2, 7); ht(3, 9);
  for (let c = 1; c <= N; c++) ws.getCell(colL(c) + "4").border = { bottom: { style: "medium", color: { argb: "FF" + C.navy } } };
  ht(4, 2); row = 6;
  for (const b of F.blocks) {
    if (b.t === "fields") {
      for (const r of b.rows) {
        if (r.length === 1) { const f = r[0]; put(row, 1, 5, labTxt(f.ar, f.en), { fill: C.soft }); put(row, 6, N, fieldText(f, d), { ltr: f.ltr || f.iban, h: f.iban ? "left" : "right", bold: f.iban, color: f.iban ? C.navy : "000000" }); addr[f.k] = "F" + row; }
        else {
          const sp = [[1, 5, 6, 12], [13, 17, 18, 24]];
          r.forEach((f, i) => { const [a, b2, c, e] = sp[i]; put(row, a, b2, labTxt(f.ar, f.en), { fill: C.soft }); const tx = fieldText(f, d), n2 = f.calc ? asNum(tx) : null;
            put(row, c, e, n2 !== null ? n2 : tx, { ltr: f.ltr || f.calc, h: (f.ltr || f.calc) ? "left" : "right", bold: f.ltr || f.calc, color: (f.ltr || f.calc) ? C.navy : "000000", fmt: f.calc ? "#,##0.00" : undefined }); addr[f.k] = colL(c) + row; });
        }
        ws.getRow(row).height = Math.max(r[0].extra ? 44 : 31, (r[0].h || 9.2) * 2.83); row++;
      }
      row++;
    } else if (b.t === "bar") { put(row, 1, N, { richText: [{ text: b.ar + "  ", font: font({ bold: true, size: 11, color: C.navy }) }, { text: "/ " + b.en, font: font({ size: 8, color: C.gray, bold: true }) }] }, { fill: C.head, nb: true }); ht(row, 7); row++; }
    else if (b.t === "gap") { ht(row, b.h); row++; }
    else if (b.t === "note") { put(row, 1, N, b.ar + "   " + b.en, { size: 7.5, color: C.gray, nb: true }); row++; }
    else if (b.t === "statement") { put(row, 1, N, b.ar[0] + b.ar[1], { size: 8.5, fill: C.soft, nb: true }); row++; put(row, 1, N, b.en[0] + b.en[1], { size: 7.5, fill: C.soft, nb: true, ltr: true, h: "left" }); row++; }
    else if (b.t === "table") {
      const tot = 100 - b.cols.reduce((a, c) => a + c.w, 0), sp = spans([tot, ...b.cols.map(c => c.w)]), st = []; let c0 = 1; for (const s of sp) { st.push([c0, c0 + s - 1]); c0 += s; }
      put(row, st[0][0], st[0][1], "م\n#", { fill: C.head, bold: true, color: C.navy, h: "center", size: 9 });
      b.cols.forEach((c, i) => put(row, st[i + 1][0], st[i + 1][1], labTxt(c.ar, c.en), { fill: C.head, h: "center" }));
      ws.getCell(colL(st[0][0]) + row).alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      b.cols.forEach((c, i) => ws.getCell(colL(st[i + 1][0]) + row).alignment = { horizontal: "center", vertical: "middle", wrapText: true }); ws.getRow(row).height = 33; row++;
      const n = rowsFor(b, d);
      for (let r = 0; r < n; r++) {
        put(row, st[0][0], st[0][1], r + 1, { bold: true, color: C.navy, h: "center" });
        b.cols.forEach((c, i) => {
          const k = `${b.k}.${r}.${c.k}`, [a, e] = st[i + 1];
          if (c.fixedcol) { const fx = b.fixed[r]; put(row, a, e, labTxt(fx[0], fx[1]), { fill: C.soft }); ws.getRow(row).height = 31; }
          else { const tx = cellText(c, k, d), n2 = (c.num || c.calc) ? asNum(tx) : null;
            put(row, a, e, n2 !== null ? n2 : tx, { h: (c.num || c.calc || c.opts) ? "center" : "right", size: c.opts ? 8.5 : 10, fmt: c.calc ? "#,##0.00" : undefined, bold: c.calc, color: c.calc ? C.navy : "000000" }); addr[k] = colL(a) + row; }
        });
        ht(row, b.h); row++;
      }
      if (b.total) { const [a] = st[st.length - 1]; put(row, 1, a - 1, { richText: [{ text: b.total.ar + "   ", font: font({ bold: true, color: C.navy }) }, { text: b.total.en, font: font({ size: 8, color: C.gray, bold: true }) }] }, { fill: C.head });
        put(row, a, N, asNum(d[b.total.k]) ?? "", { fill: C.soft, h: "center", bold: true, color: C.navy, fmt: "#,##0.00" }); addr[b.total.k] = colL(a) + row; ht(row, b.h); row++; }
      row++;
    } else if (b.t === "photos") {
      const photos = cur.photos || []; if (!photos.length) continue;
      put(row, 1, N, { richText: [{ text: b.bar.ar + "  ", font: font({ bold: true, size: 11, color: C.navy }) }, { text: "/ " + b.bar.en, font: font({ size: 8, color: C.gray, bold: true }) }] }, { fill: C.head, nb: true }); ht(row, 7); row++;
      const span = N / PHOTOS_PER_ROW, boxW = 255, boxH = 175;
      for (let i = 0; i < photos.length; i += PHOTOS_PER_ROW) {
        const imgRow = row; ws.getRow(imgRow).height = boxH * 0.75 + 6; row++;
        for (let j = 0; j < PHOTOS_PER_ROW; j++) {
          const p = photos[i + j], c1 = 1 + j * span, c2 = c1 + span - 1;
          if (!p) { put(imgRow, c1, c2, "", {}); put(row, c1, c2, "", {}); continue; }
          put(imgRow, c1, c2, "", {}); const k = Math.min(boxW / p.w, boxH / p.h), iw = Math.round(p.w * k), ih = Math.round(p.h * k);
          const id2 = wb.addImage({ buffer: await p.blob.arrayBuffer(), extension: "jpeg" });
          ws.addImage(id2, { tl: { col: c1 - 1 + Math.max(0, (boxW - iw) / 2) / 33.7, row: imgRow - 1 + 0.03 }, ext: { width: iw, height: ih }, editAs: "oneCell" });
          const cap = String(d["pcap." + p.id] || "").trim();
          put(row, c1, c2, `${i + j + 1}${cap ? "  —  " + cap : ""}`, { h: "center", size: 9 });
        }
        ht(row, 6.5); row++;
      }
      row++;
    } else if (b.t === "sig") {
      const roles = rolesFor(id, b.roles), n = roles.length, sp = spans([16, ...roles.map(() => 84 / n)]), st = []; let c0 = 1; for (const s of sp) { st.push([c0, c0 + s - 1]); c0 += s; }
      put(row, st[0][0], st[0][1], "", { fill: C.head }); roles.forEach((r, i) => { put(row, st[i + 1][0], st[i + 1][1], labTxt(r[0], r[1]), { fill: C.head }); ws.getCell(colL(st[i + 1][0]) + row).alignment = { horizontal: "center", vertical: "middle", wrapText: true }; }); ws.getRow(row).height = 33; row++;
      for (const rk of b.rows) { put(row, st[0][0], st[0][1], labTxt(SIG_ROWS[rk][0], SIG_ROWS[rk][1]), { fill: C.soft }); roles.forEach((_, i) => put(row, st[i + 1][0], st[i + 1][1], rk === "sign" ? "" : (d[`sig.${i}.${rk}`] || ""), { h: "center" })); ws.getRow(row).height = Math.max(31, SIG_ROWS[rk][2] * 2.83); row++; }
    }
  }
  row++; put(row, 1, N, settings.footer || "", { size: 7.5, color: C.gray, h: "center", nb: true });
  // live formulas (rounded per line, exactly like the on-screen calculation)
  if (id === "PO" || id === "PAY") {
    const b = formBlock(id, "table"), tots = [];
    for (let r = 0; r < b.n; r++) {
      const q = addr[`items.${r}.qty`], p = addr[`items.${r}.price`], tt = addr[`items.${r}.total`]; tots.push(tt);
      const res = asNum(d[`items.${r}.total`]); ws.getCell(tt).value = { formula: `IF(OR(${q}="",${p}=""),"",ROUND(${q}*${p},2))`, result: res ?? "" };
    }
    const sumF = `SUM(${tots[0]}:${tots[tots.length - 1]})`;
    if (id === "PO") {
      ws.getCell(addr.subtotal).value = { formula: sumF, result: asNum(d.subtotal) ?? 0 };
      ws.getCell(addr.vat).value = { formula: `ROUND(${addr.subtotal}*${settings.vat / 100},2)`, result: asNum(d.vat) ?? 0 };
      ws.getCell(addr.grand).value = { formula: `${addr.subtotal}+${addr.vat}`, result: asNum(d.grand) ?? 0 };
    } else ws.getCell(addr.total).value = { formula: sumF, result: asNum(d.total) ?? 0 };
  }
  ws.pageSetup.printArea = `A1:${colL(N)}${row}`;
  const buf = await wb.xlsx.writeBuffer(); return new Blob([buf], { type: MIME.xlsx });
}

/* ---------- saving / sharing the generated files ---------- */
const MAKERS = { pdf: makePDF, docx: makeDOCX, xlsx: makeXLSX };
const isDesk = () => !!window.showDirectoryPicker;
async function buildFiles(fmts) {
  const out = [], base = fileBase();
  for (const f of fmts) { const blob = await MAKERS[f](); out.push(new File([blob], `${base}.${f}`, { type: MIME[f] })); }
  return out;
}
async function writeToFolder(files) {
  const dir = await formDir(cur.form);
  for (const f of files) { const w = await (await dir.getFileHandle(f.name, { create: true })).createWritable(); await w.write(f); await w.close(); }
  return `${DIR.ROOT_NAME} / ${fdName(cur.form)}`;
}
function downloadFile(f) { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
function readyDialog(files, note) {
  const dlg = $("#dlgReady"); $("#readyList").innerHTML = files.map(f => `<li>📄 ${esc(f.name)} <small>${Math.max(1, Math.round(f.size / 1024))} KB</small></li>`).join("");
  $("#readyNote").textContent = note || "";
  const canShare = navigator.canShare && navigator.canShare({ files });
  $("#btnShare").style.display = canShare ? "" : "none";
  $("#btnShare").onclick = async () => { try { await navigator.share({ files, title: files[0].name }); dlg.close(); } catch (e) { if (e.name !== "AbortError") uiAlert(t("exp.shareFail", { msg: e.message })); } };
  $("#btnDl").onclick = () => { files.forEach(downloadFile); dlg.close(); toast(t("exp.downloaded")); };
  $("#btnAsk").style.display = window.showSaveFilePicker ? "" : "none";
  $("#btnAsk").onclick = async () => { dlg.close(); await saveAsk(files); };
  dlg.showModal();
}
async function saveAsk(files) {
  for (const f of files) {
    try {
      const ext = f.name.split(".").pop();
      const h = await window.showSaveFilePicker({ id: "exp-" + cur.form, suggestedName: f.name, types: [{ description: FMT_LABEL[ext], accept: { [MIME[ext]]: ["." + ext] } }] });
      const w = await h.createWritable(); await w.write(f); await w.close(); toast(t("exp.saved", { name: h.name }));
    } catch (e) {
      if (e.name === "AbortError") return;
      if (e.name === "SecurityError" || e.name === "NotAllowedError") return readyDialog(files, t("exp.pressToChoose"));
      uiAlert(e.message); return;
    }
  }
}
async function exportAs(fmts, silent) {
  if (!cur) return;
  busy(t("exp.preparing", { fmt: fmts.map(f => FMT_LABEL[f]).join(" + ") }));
  let files;
  try { await new Promise(r => setTimeout(r, 30)); files = await buildFiles(fmts); }
  catch (e) { busy(false); console.error(e); uiAlert(t("exp.fail", { msg: e.message })); return; }
  busy(false);
  if (isDesk()) {
    const mode = settings.out.desk;
    if (mode === "folder" || silent) {
      if (DIR.ok) { try { const where = await writeToFolder(files); toast(t("exp.savedIn", { where })); return; } catch (e) { uiAlert(t("exp.folderFail", { msg: e.message })); } }
      if (silent) return;
      return readyDialog(files, t("exp.folderOffline"));
    }
    if (mode === "ask") return saveAsk(files);
    files.forEach(downloadFile); toast(t("exp.downloadedShort")); return;
  }
  if (settings.out.mobile === "download") { files.forEach(downloadFile); toast(t("exp.downloaded")); return; }
  readyDialog(files, t("exp.mobileNote"));
}
