/* ============================================================================
 * Data exports built from the records (pure functions — unit-tested):
 * documents register (CSV), site-visits log (CSV) and a portable SQL dump
 * that can be loaded into SQLite / PostgreSQL.
 * ========================================================================== */
const partyOf = d => d.supplier || d.beneficiary || d.taker || d.requester || d.submitted || "";
const totalOf = d => d.grand || d.total || "";

/** One row per site-visit report, with counts derived from the report content. */
function visitRows(recs) {
  const b = formBlock("SVR", "table");
  return recs.filter(r => r.form === "SVR").map(r => {
    const d = r.data || {};
    let findings = 0;
    for (let i = 0; i < MAX_ROWS; i++) if (b.cols.some(c => String(d[`findings.${i}.${c.k}`] ?? "").trim())) findings++;
    return {
      id: r.id, no: r.no || "", date: r.date || d.date || "", project: d.project || "", location: d.location || "", subject: d.subject || "",
      by: d.submitted || "", weather: d.weather || "", attendees: d.attendees || "", findings, photos: Array.isArray(d.photos) ? d.photos.length : 0, updated: r.updated || ""
    };
  }).sort((a, b) => (b.date + b.no).localeCompare(a.date + a.no));
}

/** Documents register as CSV text (UTF-8 BOM added by the caller). `L` = header labels. */
function buildRegisterCSV(recs, L) {
  const rows = [[L.form, L.no, L.date, L.project, L.party, L.total, L.updated]];
  for (const r of [...recs].sort((a, b) => (a.form + a.no).localeCompare(b.form + b.no))) {
    rows.push([FORMS[r.form] ? FORMS[r.form].ar + " / " + FORMS[r.form].en : r.form, r.no, r.date, r.data.project || "", partyOf(r.data), totalOf(r.data), fmtStamp(r.updated)]);
  }
  return rows.map(csvRow).join("\r\n");
}
function buildVisitsCSV(recs, L) {
  const rows = [[L.no, L.date, L.project, L.location, L.subject, L.by, L.weather, L.attendees, L.findings, L.photos, L.updated]];
  for (const v of visitRows(recs)) rows.push([v.no, v.date, v.project, v.location, v.subject, v.by, v.weather, v.attendees, v.findings, v.photos, fmtStamp(v.updated)]);
  return rows.map(csvRow).join("\r\n");
}

/**
 * Portable SQL dump (standard SQL — SQLite and PostgreSQL). Strings follow the standard: only the single quote is special.
 * MySQL/MariaDB treat the backslash as an escape character by default, so the header tells the person loading it to switch that off first.
 *   documents   every saved document, full content as JSON
 *   site_visits one row per visit report (queryable columns)
 */
function buildSQL(recs, meta = {}) {
  const out = [];
  out.push(`-- ${meta.app || "Sanad"} export · ${meta.date || today()} · ${recs.length} documents`);
  out.push("-- Loads into SQLite and PostgreSQL as is. For MySQL / MariaDB run first:  SET sql_mode = CONCAT(@@sql_mode, ',NO_BACKSLASH_ESCAPES');");
  out.push(`CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY, form TEXT NOT NULL, doc_no TEXT, doc_date TEXT, project TEXT, party TEXT, total TEXT,
  created_at TEXT, updated_at TEXT, data_json TEXT NOT NULL, UNIQUE (form, doc_no));`);
  out.push(`CREATE TABLE IF NOT EXISTS site_visits (
  report_no TEXT PRIMARY KEY, visit_date TEXT, project TEXT, location TEXT, subject TEXT, submitted_by TEXT,
  weather TEXT, attendees TEXT, findings_count INTEGER, photos_count INTEGER, updated_at TEXT);`);
  out.push("BEGIN;");
  for (const r of recs) {
    const d = { ...r.data }; delete d.photos; // photos are binary: they stay in the app / backup file
    out.push(`INSERT INTO documents (id, form, doc_no, doc_date, project, party, total, created_at, updated_at, data_json) VALUES (${[r.id, r.form, r.no || null, r.date || null, r.data.project || null, partyOf(r.data) || null, totalOf(r.data) || null, r.created || null, r.updated || null, JSON.stringify(d)].map(sqlStr).join(", ")});`);
  }
  for (const v of visitRows(recs)) {
    out.push(`INSERT INTO site_visits (report_no, visit_date, project, location, subject, submitted_by, weather, attendees, findings_count, photos_count, updated_at) VALUES (${[v.no || v.id, v.date, v.project, v.location, v.subject, v.by, v.weather, v.attendees].map(sqlStr).join(", ")}, ${v.findings | 0}, ${v.photos | 0}, ${sqlStr(v.updated)});`);
  }
  out.push("COMMIT;");
  return out.join("\n") + "\n";
}
