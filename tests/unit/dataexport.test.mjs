import { test } from "node:test";
import assert from "node:assert/strict";
import { load, plain } from "./load.mjs";

const { get } = await load();
const L = { form: "Form", no: "No", date: "Date", project: "Project", party: "Party", total: "Total", updated: "Updated", location: "Location", subject: "Subject", by: "By", weather: "Weather", attendees: "Attendees", findings: "Findings", photos: "Photos" };

const rec = (over = {}) => ({ id: "r1", form: "MR", no: "MR-2030-0001", date: "2030-01-05", created: "2030-01-05T08:00:00.000Z", updated: "2030-01-05T09:30:00.000Z", data: { project: "Tower", requester: "Sara" }, ...over });
const svr = (n, date, extra = {}) => rec({ id: "s" + n, form: "SVR", no: `SVR-2030-000${n}`, date, data: { project: "Tower", location: "Block A", subject: "Pour", submitted: "Omar", ...extra } });

test("visitRows: only site-visit reports, newest first, with derived counts", () => {
  const rows = plain(get("visitRows")([
    rec(),
    svr(1, "2030-02-01", { "findings.0.area": "Slab", "findings.2.action": "Fix", "findings.1.owner": "  ", photos: ["p1", "p2", "p3"] }),
    svr(2, "2030-03-01")
  ]));
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(r => r.no), ["SVR-2030-0002", "SVR-2030-0001"]);
  const a = rows[1];
  assert.equal(a.findings, 2, "rows with text count; whitespace-only rows do not");
  assert.equal(a.photos, 3);
  assert.equal(a.by, "Omar");
  assert.equal(rows[0].photos, 0);
});

test("buildRegisterCSV: header, one row per document, stable order", () => {
  const csv = get("buildRegisterCSV")([rec({ id: "b", form: "PO", no: "PO-2030-0001", data: { project: "Tower", supplier: "ACME", grand: "115.00" } }), rec()], L);
  const lines = csv.split("\r\n");
  assert.equal(lines[0], '"Form","No","Date","Project","Party","Total","Updated"');
  assert.equal(lines.length, 3);
  assert.ok(lines[1].includes("MR-2030-0001"), "sorted by form+no: MR before PO");
  assert.ok(lines[2].includes('"ACME","115.00"'));
  assert.ok(lines[1].includes("2030-01-05 09:30"));
});

test("CSV exports neutralise formula injection in user text", () => {
  const csv = get("buildRegisterCSV")([rec({ data: { project: '=HYPERLINK("http://evil")', requester: "+1" } })], L);
  assert.ok(csv.includes(`"'=HYPERLINK(""http://evil"")"`), csv);
  const v = get("buildVisitsCSV")([svr(1, "2030-01-01", { subject: "@SUM(A1)" })], L);
  assert.ok(v.includes(`"'@SUM(A1)"`));
});

test("buildVisitsCSV has the visit columns", () => {
  const csv = get("buildVisitsCSV")([svr(1, "2030-01-01", { photos: ["a"] })], L).split("\r\n");
  assert.equal(csv[0], '"No","Date","Project","Location","Subject","By","Weather","Attendees","Findings","Photos","Updated"');
  assert.ok(csv[1].startsWith('"SVR-2030-0001","2030-01-01","Tower","Block A","Pour","Omar"'));
});

test("buildSQL: portable schema, one insert per document, quotes escaped, photos excluded", () => {
  const sql = get("buildSQL")([rec({ data: { project: "O'Brien Tower", photos: ["data:image/png;base64,AAAA"] } }), svr(1, "2030-02-01", { photos: ["p1"] })], { app: "Sanad", date: "2030-02-02" });
  assert.match(sql, /^-- Sanad export · 2030-02-02 · 2 documents/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS documents/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS site_visits/);
  assert.ok(sql.includes("BEGIN;") && sql.trimEnd().endsWith("COMMIT;"));
  assert.ok(sql.includes("O''Brien Tower"));
  assert.ok(!sql.includes("data:image"), "binary photos stay out of the dump");
  assert.equal((sql.match(/INSERT INTO documents/g) || []).length, 2);
  assert.equal((sql.match(/INSERT INTO site_visits/g) || []).length, 1);
});

test("buildSQL: the dump loads into a real SQL engine and can be queried", async t => {
  let DatabaseSync;
  try { ({ DatabaseSync } = await import("node:sqlite")); } catch { return t.skip("node:sqlite is not available in this Node version"); }
  const sql = get("buildSQL")([
    rec({ data: { project: "O'Brien; DROP TABLE documents;--", requester: "x" } }),
    rec({ id: "r2", form: "PO", no: "PO-2030-0001", data: { project: "Tower", supplier: "ACME", grand: "115.00" } }),
    svr(1, "2030-02-01", { "findings.0.area": "a", photos: ["p1", "p2"] })
  ], { date: "2030-02-02" });
  const db = new DatabaseSync(":memory:");
  db.exec(sql);
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM documents").get().c, 3);
  assert.equal(db.prepare("SELECT project FROM documents WHERE id='r1'").get().project, "O'Brien; DROP TABLE documents;--");
  assert.equal(db.prepare("SELECT party, total FROM documents WHERE form='PO'").get().party, "ACME");
  const v = db.prepare("SELECT findings_count AS f, photos_count AS p, submitted_by AS s FROM site_visits").get();
  assert.deepEqual({ f: v.f, p: v.p, s: v.s }, { f: 1, p: 2, s: "Omar" });
  assert.throws(() => db.exec("INSERT INTO documents (id, form, doc_no, data_json) VALUES ('x','MR','MR-2030-0001','{}')"), /UNIQUE/i, "the number is unique per form in the dump too");
  db.close();
});

test("buildSQL: no NUL bytes, standard quoting, and a header that tells MySQL users what to switch off", () => {
  const nul = String.fromCharCode(0), bs = String.fromCharCode(92);
  const sql = get("buildSQL")([rec({ data: { project: "A" + nul + "B", notes: "x" + bs, party: "O'Hara" } })], { app: "Sanad", date: "2030-02-02" });
  assert.ok(!sql.includes(nul), "a NUL byte would make PostgreSQL reject the whole file");
  assert.ok(sql.split("\n")[1].includes("NO_BACKSLASH_ESCAPES") && sql.split("\n")[1].startsWith("--"), "the MySQL note is a comment on line 2: " + sql.split("\n")[1]);
  assert.ok(sql.includes("'AB'"), "the project survives, minus the NUL");
});
