/* ============================================================================
 * Form definitions
 * Every form is data: the renderer, validators, exporters (PDF/Word/Excel),
 * the user manual and the tests are all driven from this single table.
 *
 * Block types: fields | bar | table | sig | photos | gap | note | statement
 * Field flags : auto (auto-number)  date  proj (project)  user (current user)
 *               ltr  center  calc  opts  extra  span  h (min height, mm)
 *               ml (multi-line text)  iban  period  ref (reference to a form)
 * Form flags  : paginate (flow onto extra A4 sheets automatically)
 *               required (keys that must be filled)  itemRule (item columns)
 * Table flags : n (minimum rows)  grow (rows grow as the user fills them)
 * ========================================================================== */
const FORMS = {
  MR: {
    code: "F-PRC-01", ar: "طلب مواد", en: "Material Requisition (MR)", prefix: "MR",
    required: ["no", "date", "project", "requester"], itemRule: ["item", "qty"],
    blocks: [
      { t: "fields", rows: [
        [{ k: "no", ar: "رقم الطلب", en: "MR No.", auto: 1, ltr: 1 }, { k: "date", ar: "التاريخ", en: "Date", date: 1 }],
        [{ k: "project", ar: "المشروع", en: "Project", proj: 1 }, { k: "location", ar: "المبنى / الموقع", en: "Building / Location" }],
        [{ k: "requester", ar: "مقدم الطلب", en: "Requested By" }, { k: "reqdate", ar: "تاريخ الاحتياج", en: "Required Date" }],
        [{ k: "priority", ar: "الأولوية", en: "Priority", opts: [["urgent", "عاجل", "Urgent"], ["normal", "عادي", "Normal"]] }, { k: "po", ar: "رقم أمر الشراء", en: "PO No.", ltr: 1 }]
      ] },
      { t: "bar", ar: "الأصناف المطلوبة", en: "Requested Items" },
      { t: "table", k: "items", n: 10, h: 8.2, cols: [
        { k: "item", ar: "الصنف", en: "Item", w: 26 }, { k: "spec", ar: "المواصفة", en: "Specification", w: 27 },
        { k: "unit", ar: "الوحدة", en: "Unit", w: 10 }, { k: "qty", ar: "الكمية", en: "Qty", w: 10, num: 1 }, { k: "notes", ar: "ملاحظات", en: "Notes", w: 22 }
      ] },
      { t: "bar", ar: "الاعتمادات", en: "Approvals" },
      { t: "sig", roles: [["مقدم الطلب", "Requested By"], ["مهندس الموقع", "Site Engineer"], ["مدير المشروع", "Project Manager"], ["استلام المشتريات", "Received by Procurement"]], rows: ["name", "sign", "date"] }
    ]
  },

  PO: {
    code: "F-PRC-02", ar: "أمر شراء", en: "Purchase Order (PO)", prefix: "PO", from: ["MR"],
    required: ["no", "date", "project", "supplier", "currency"], itemRule: ["item", "qty", "price"],
    blocks: [
      { t: "fields", rows: [
        [{ k: "no", ar: "رقم أمر الشراء", en: "PO No.", auto: 1, ltr: 1 }, { k: "date", ar: "التاريخ", en: "Date", date: 1 }],
        [{ k: "project", ar: "المشروع", en: "Project", proj: 1 }, { k: "mr", ar: "مرجع طلب المواد", en: "MR Ref.", ltr: 1, ref: "MR" }],
        [{ k: "supplier", ar: "المورد", en: "Supplier" }, { k: "contact", ar: "رقم التواصل", en: "Contact No.", ltr: 1 }],
        [{ k: "deldate", ar: "موعد التسليم", en: "Delivery Date" }, { k: "delloc", ar: "موقع التسليم", en: "Delivery Location" }],
        [{ k: "terms", ar: "شروط السداد", en: "Payment Terms", span: 1, opts: [["credit", "أجل", "Credit"], ["cash", "نقدي", "Cash"], ["advance", "دفعة مقدمة", "Advance"]],
          extra: { k: "ipc", ar: "مرتبط بالمستخلص؟", en: "Tied to IPC?", opts: [["yes", "نعم", "Yes"], ["no", "لا", "No"]] } }]
      ] },
      { t: "bar", ar: "الأصناف", en: "Items" },
      { t: "table", k: "items", n: 5, h: 8.8, cols: [
        { k: "item", ar: "الصنف", en: "Item", w: 23 }, { k: "spec", ar: "المواصفة", en: "Specification", w: 23 },
        { k: "unit", ar: "الوحدة", en: "Unit", w: 8 }, { k: "qty", ar: "الكمية", en: "Qty", w: 9, num: 1 },
        { k: "price", ar: "سعر الوحدة", en: "Unit Price", w: 14, num: 1 }, { k: "total", ar: "الإجمالي", en: "Total", w: 16, calc: 1 }
      ] },
      { t: "gap", h: 4 },
      { t: "fields", rows: [
        [{ k: "subtotal", ar: "الإجمالي قبل الضريبة", en: "Subtotal", calc: 1 }, { k: "vat", ar: "ضريبة القيمة المضافة", en: "VAT", calc: 1 }],
        [{ k: "grand", ar: "الإجمالي الكلي", en: "Grand Total", calc: 1 }, { k: "currency", ar: "العملة", en: "Currency", opts: [["sar", "ريال سعودي", "SAR"], ["other", "أخرى", "Other"]] }]
      ] },
      { t: "gap", h: 5 },
      { t: "fields", rows: [[{ k: "special", ar: "شروط وملاحظات خاصة", en: "Special Terms / Notes", span: 1, h: 11, ml: 1 }]] },
      { t: "note", ar: "ملاحظة: لا تُقبل الفاتورة دون بوليصة تسليم موقَّعة من المخوَّل.", en: "Note: invoices are not accepted without a delivery note signed by the authorized person." },
      { t: "gap", h: 4 },
      { t: "bar", ar: "الاعتمادات", en: "Approvals" },
      { t: "sig", roles: [["أعدّه (المشتريات)", "Prepared by (Procurement)"], ["راجعه", "Reviewed by"], ["اعتمده", "Approved by"], ["استلام المورد", "Supplier Acknowledgment"]], rows: ["name", "sign", "date"] }
    ]
  },

  GRN: {
    code: "F-PRC-03", ar: "محضر استلام مواد", en: "Goods Receipt Note (GRN)", prefix: "GRN", from: ["PO"],
    required: ["no", "date", "project", "supplier", "po"], itemRule: ["item", "qrec"],
    blocks: [
      { t: "fields", rows: [
        [{ k: "no", ar: "رقم المحضر", en: "GRN No.", auto: 1, ltr: 1 }, { k: "date", ar: "التاريخ ووقت الوصول", en: "Date & Arrival Time", date: 1 }],
        [{ k: "project", ar: "المشروع", en: "Project", proj: 1 }, { k: "location", ar: "المبنى / الموقع", en: "Building / Location" }],
        [{ k: "supplier", ar: "المورد", en: "Supplier" }, { k: "po", ar: "رقم أمر الشراء", en: "PO No.", ltr: 1, ref: "PO" }],
        [{ k: "dn", ar: "رقم بوليصة التسليم", en: "DN No.", ltr: 1 }, { k: "truck", ar: "الشاحنة / السائق", en: "Truck / Driver" }]
      ] },
      { t: "bar", ar: "المواد المستلمة", en: "Received Materials" },
      { t: "table", k: "items", n: 4, h: 8.5, cols: [
        { k: "item", ar: "الصنف", en: "Item", w: 25 }, { k: "qdn", ar: "الكمية بالبوليصة", en: "Qty per DN", w: 11, num: 1 },
        { k: "qrec", ar: "الكمية المستلمة", en: "Qty Received", w: 11, num: 1 }, { k: "unit", ar: "الوحدة", en: "Unit", w: 8 },
        { k: "cond", ar: "الحالة", en: "Condition", w: 25, opts: [["acc", "مقبول", "Accepted"], ["rej", "مرفوض", "Rejected"]] },
        { k: "notes", ar: "ملاحظات", en: "Notes", w: 15 }
      ] },
      { t: "bar", ar: "فحص الاستلام", en: "Receiving Checks" },
      { t: "table", k: "checks", n: 4, h: 10, fixed: [
        ["مطابقة المواصفات المعتمدة", "Matches approved specifications"], ["سلامة المواد وخلوها من التلف", "Materials in good condition"],
        ["مطابقة الكمية لبوليصة التسليم", "Quantity matches delivery note"], ["إرفاق الشهادات / العينات إن لزم", "Certificates / samples attached if required"]
      ], cols: [{ k: "check", ar: "البند", en: "Check", w: 60, fixedcol: 1 }, { k: "res", ar: "النتيجة", en: "Result", w: 34, opts: [["yes", "نعم", "Yes"], ["no", "لا", "No"]] }] },
      { t: "bar", ar: "التوقيعات", en: "Signatures" },
      { t: "sig", roles: [["المستلم المخوّل", "Authorized Receiver"], ["السائق / مندوب المورد", "Driver / Supplier Rep."], ["مهندس الموقع", "Site Engineer"], ["المشتريات", "Procurement"]], rows: ["name", "sign", "date"] }
    ]
  },

  AUT: {
    code: "F-PRC-04", ar: "مصفوفة الصلاحيات", en: "Authority Matrix", prefix: "AUT",
    required: ["project", "date", "prepared"],
    blocks: [
      { t: "fields", rows: [
        [{ k: "project", ar: "المشروع", en: "Project", proj: 1 }, { k: "date", ar: "تاريخ السريان", en: "Effective Date", date: 1 }],
        [{ k: "prepared", ar: "أعدّت بواسطة", en: "Prepared by", user: 1 }, { k: "approved", ar: "اعتمدها", en: "Approved by" }]
      ] },
      { t: "bar", ar: "مصفوفة الإجراءات والصلاحيات", en: "Actions & Approval Limits" },
      { t: "table", k: "acts", n: 10, h: 10.2, fixed: [
        ["رفع طلب مواد", "Raise MR"], ["اعتماد طلب المواد", "Approve MR"], ["إصدار طلب عرض سعر", "Issue RFQ"], ["اعتماد مقارنة العروض", "Approve Bid Comparison"],
        ["إصدار أمر الشراء", "Issue PO"], ["اعتماد أمر الشراء", "Approve PO"], ["التوقيع على بوليصة التسليم", "Sign Delivery Note"],
        ["اعتماد مطابقة الفاتورة", "Verify Invoice"], ["طلب الصرف", "Payment Request"], ["اعتماد الصرف", "Approve Payment"]
      ], cols: [
        { k: "act", ar: "الإجراء", en: "Action", w: 26, fixedcol: 1 }, { k: "resp", ar: "المسؤول", en: "Responsible", w: 18 },
        { k: "limit", ar: "الحد الأقصى للمبلغ", en: "Limit", w: 16 }, { k: "appr", ar: "جهة الاعتماد", en: "Approver", w: 16 }, { k: "notes", ar: "ملاحظات", en: "Notes", w: 18 }
      ] },
      { t: "bar", ar: "المخوّلون بالتوقيع", en: "Authorized Signatories" },
      { t: "table", k: "signers", n: 4, h: 9, cols: [
        { k: "name", ar: "الاسم", en: "Name", w: 20 }, { k: "pos", ar: "الوظيفة", en: "Position", w: 16 },
        { k: "auth", ar: "الصلاحية", en: "Authority", w: 38, multi: 1, opts: [["mr", "طلب", "MR"], ["dn", "استلام", "DN"], ["po", "شراء", "PO"]] },
        { k: "spec", ar: "نموذج التوقيع", en: "Specimen Signature", w: 20 }
      ] }
    ]
  },

  HND: {
    code: "F-PRC-05", ar: "تسليم عهدة", en: "Custody Handover", prefix: "HND",
    required: ["no", "date", "project", "giver", "taker", "purpose"], itemRule: ["desc", "qty"],
    blocks: [
      { t: "fields", rows: [
        [{ k: "no", ar: "رقم التسليم", en: "Handover No.", auto: 1, ltr: 1 }, { k: "date", ar: "التاريخ", en: "Date", date: 1 }],
        [{ k: "project", ar: "المشروع", en: "Project", proj: 1 }, { k: "location", ar: "الموقع / المبنى", en: "Location / Building" }],
        [{ k: "giver", ar: "المسلِّم", en: "Handed over by" }, { k: "giverpos", ar: "الوظيفة", en: "Position" }],
        [{ k: "taker", ar: "المستلِم", en: "Handed over to" }, { k: "takerpos", ar: "الوظيفة / الرقم الوظيفي", en: "Position / ID" }],
        [{ k: "purpose", ar: "الغرض من العهدة", en: "Purpose", span: 1, ml: 1 }],
        [{ k: "period", ar: "مدة العهدة", en: "Custody Period", span: 1, period: 1 }]
      ] },
      { t: "bar", ar: "بيان العهدة المسلَّمة", en: "Custody Items Handed Over" },
      { t: "table", k: "items", n: 8, h: 8.6, cols: [
        { k: "desc", ar: "وصف العهدة", en: "Description", w: 23 }, { k: "unit", ar: "الوحدة", en: "Unit", w: 8 }, { k: "qty", ar: "الكمية", en: "Qty", w: 8.5, num: 1 },
        { k: "cond", ar: "الحالة عند التسليم", en: "Condition", w: 35, opts: [["new", "جديد", "New"], ["good", "جيد", "Good"], ["used", "مستعمل", "Used"]] },
        { k: "notes", ar: "ملاحظات", en: "Notes", w: 19.5 }
      ] },
      { t: "fields", rows: [[{ k: "notes", ar: "ملاحظات", en: "Notes", span: 1, h: 11, ml: 1 }]] },
      { t: "statement", ar: ["إقرار المسلِّم: ", "أقرّ بأنني سلّمت العهدة الموضحة أعلاه إلى المستلِم بالحالة والكميات المذكورة."],
        en: ["Handover statement: ", "I confirm that I have handed over the custody listed above to the receiver in the stated condition and quantities."] },
      { t: "bar", ar: "التوقيعات", en: "Signatures" },
      { t: "sig", roles: [["المسلِّم", "Handed over by"], ["المستلِم", "Received by"], ["مهندس الموقع", "Site Engineer"], ["الاعتماد", "Approved by"]], rows: ["name", "sign", "date"] }
    ]
  },

  PAY: {
    code: "F-PRC-07", ar: "أمر دفع", en: "Payment Order", prefix: "PAY", from: ["PO"],
    required: ["no", "date", "invoice", "project", "beneficiary", "bank", "iban"], itemRule: ["desc", "qty", "price"],
    blocks: [
      { t: "fields", rows: [
        [{ k: "no", ar: "رقم أمر الدفع", en: "Payment Order No.", auto: 1, ltr: 1, center: 1 }, { k: "date", ar: "التاريخ", en: "Date", date: 1 }],
        [{ k: "invoice", ar: "رقم الفاتورة", en: "Invoice No.", ltr: 1 }, { k: "project", ar: "اسم المشروع", en: "Project Name", proj: 1 }]
      ] },
      { t: "bar", ar: "المحتوى والمبلغ", en: "Description & Amount" },
      { t: "table", k: "items", n: 8, h: 8.8, total: { ar: "الإجمالي", en: "Total (SAR)", k: "total" }, cols: [
        { k: "desc", ar: "البيان / المحتوى", en: "Description", w: 46 }, { k: "qty", ar: "العدد", en: "QTY", w: 18, num: 1 },
        { k: "price", ar: "سعر الوحدة", en: "Unit price", w: 15, num: 1 }, { k: "total", ar: "المبلغ الإجمالي", en: "Total Price", w: 10.5, calc: 1 }
      ] },
      { t: "fields", rows: [[{ k: "words", ar: "المبلغ كتابةً", en: "Amount in Words", span: 1 }]] },
      { t: "bar", ar: "بيانات التحويل البنكي", en: "Bank Transfer Details" },
      { t: "fields", rows: [
        [{ k: "beneficiary", ar: "اسم المستفيد", en: "Beneficiary" }, { k: "bank", ar: "اسم البنك", en: "Bank Name" }],
        [{ k: "iban", ar: "رقم الآيبان", en: "IBAN", span: 1, iban: 1 }],
        [{ k: "notes", ar: "ملاحظات", en: "Notes", span: 1, h: 11, ml: 1 }]
      ] },
      { t: "bar", ar: "الموقِّعون", en: "Signatories" },
      { t: "sig", roles: [["المشتريات", "Procurement"], ["قسم الحسابات", "Financial Department"], ["مهندس المشروع", "Project Engineer"], ["المدير التنفيذي", "Executive Director"]], rows: ["name", "sign"] }
    ]
  },

  SVR: {
    code: "F-PRC-08", ar: "تقرير زيارة موقع", en: "Site Visit Report", prefix: "SVR", paginate: true,
    required: ["no", "date", "project", "location", "subject", "submitted"],
    blocks: [
      { t: "fields", rows: [
        [{ k: "no", ar: "رقم التقرير", en: "Report No.", auto: 1, ltr: 1 }, { k: "date", ar: "تاريخ الزيارة", en: "Visit Date", date: 1 }],
        [{ k: "project", ar: "المشروع", en: "Project", proj: 1 }, { k: "location", ar: "الموقع / المباني", en: "Location / Buildings" }],
        [{ k: "subject", ar: "موضوع الزيارة", en: "Visit Subject" }, { k: "submitted", ar: "مقدّم التقرير", en: "Submitted By", user: 1 }],
        [{ k: "weather", ar: "حالة الطقس", en: "Weather" }, { k: "attendees", ar: "الحاضرون", en: "Attendees" }]
      ] },
      { t: "bar", ar: "مقدمة وملخص الزيارة", en: "Introduction & Visit Summary" },
      { t: "fields", rows: [
        [{ k: "introduction", ar: "مقدمة الزيارة والغرض منها", en: "Introduction & Purpose", span: 1, h: 11, ml: 1 }],
        [{ k: "summary", ar: "ملخص الحالة الراهنة", en: "Current Status Summary", span: 1, h: 12, ml: 1 }]
      ] },
      { t: "bar", ar: "الملاحظات والمعوقات والإجراءات المطلوبة", en: "Observations, Obstructions & Required Actions" },
      { t: "table", k: "findings", n: 3, h: 10, grow: 1, cols: [
        { k: "area", ar: "البند / المنطقة", en: "Area / Item", w: 20 }, { k: "observation", ar: "الملاحظة أو المعوق", en: "Observation / Obstruction", w: 30 },
        { k: "action", ar: "الإجراء المطلوب", en: "Required Action", w: 30 }, { k: "owner", ar: "المسؤول", en: "Owner", w: 14 }
      ] },
      { t: "photos", k: "photos", bar: { ar: "الصور والمرفقات الميدانية", en: "Site Photos & Attachments" } },
      { t: "bar", ar: "التوصية والموعد التالي", en: "Recommendation & Next Follow-up" },
      { t: "fields", rows: [
        [{ k: "recommendation", ar: "التوصيات", en: "Recommendations", span: 1, h: 11, ml: 1 }],
        [{ k: "nextvisit", ar: "الإجراء أو موعد المتابعة القادم", en: "Next Action / Follow-up Date", span: 1, h: 8, ml: 1 }]
      ] },
      { t: "bar", ar: "الاعتمادات", en: "Approvals" },
      { t: "sig", roles: [["مقدّم التقرير", "Submitted by"], ["مهندس الموقع", "Site Engineer"], ["مدير المشروع", "Project Manager"], ["الاعتماد", "Approved by"]], rows: ["name", "sign", "date"] }
    ]
  }
};
const ORDER = ["MR", "PO", "GRN", "AUT", "HND", "PAY", "SVR"];
/** Is `id` one of OUR forms? (FORMS is a plain object, so `FORMS["toString"]` would be truthy — never test an outside value that way.) */
const isForm = id => typeof id === "string" && Object.hasOwn(FORMS, id);

/* ---------- helpers over the definitions (pure) ---------- */
const MAX_ROWS = 120;       // hard cap for growable tables
const MAX_PHOTOS = 200;     // per report

function formBlock(id, t) { return FORMS[id].blocks.find(b => b.t === t); }

/** Iterate every field object of a form. */
function formFields(id) {
  const out = [];
  for (const b of FORMS[id].blocks) {
    if (b.t !== "fields") continue;
    for (const row of b.rows) for (const f of row) out.push(f);
  }
  return out;
}

/** Bilingual label of a top-level field, in the requested UI language. */
function fieldLabel(id, k, lang) {
  const f = formFields(id).find(x => x.k === k);
  if (!f) return k;
  return lang === "en" ? f.en : f.ar;
}

/** Does the form contain a block of this type? */
const hasBlock = (id, t) => FORMS[id].blocks.some(b => b.t === t);

/**
 * Number of rows a table shows. Fixed tables show `n`; growable tables show
 * the filled rows plus one spare row (never fewer than `n`).
 */
function rowsFor(b, data) {
  if (!b.grow) return b.n;
  let last = -1;
  for (let r = 0; r < MAX_ROWS; r++) {
    if (b.cols.some(c => String(data[`${b.k}.${r}.${c.k}`] ?? "").trim())) last = r;
  }
  return Math.min(MAX_ROWS, Math.max(b.n, last + 2));
}
