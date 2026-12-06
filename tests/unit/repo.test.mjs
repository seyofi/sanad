// The repository itself: the files a public project needs exist, agree with each other, and link to things that exist.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./load.mjs";
import { privateHits } from "./privacy.mjs";

const rd = f => fs.readFileSync(path.join(ROOT, f), "utf8");
const exists = f => fs.existsSync(path.join(ROOT, f));
const pkg = JSON.parse(rd("package.json"));

test("the files a public repository needs are there", () => {
  for (const f of ["README.md", "README.ar.md", "LICENSE", "CONTRIBUTING.md", "CLAUDE.md", "CHANGELOG.md", "THIRD_PARTY_NOTICES.md", ".gitignore", ".gitattributes",
    ".github/workflows/ci.yml", ".github/workflows/release.yml", ".github/workflows/pages.yml", ".github/pull_request_template.md", ".githooks/pre-commit", "vendor/README.md", "features.json", "brand/BRAND.md"])
    assert.ok(exists(f), f + " exists");
});

test("version, licence and Node requirement agree across package.json, features.json, LICENSE and CI", () => {
  const F = JSON.parse(rd("features.json"));
  assert.equal(pkg.version, F.version, "package.json and features.json versions");
  assert.equal(F.changelog[0].version, pkg.version, "the newest changelog entry is the current version");
  assert.equal(pkg.license, "SEE LICENSE IN LICENSE");
  const lic = rd("LICENSE");
  assert.match(lic, /^Required Notice: Copyright \(c\) 2026 Seyofi Intelligent Core$/m, "the Required Notice line the licence asks everyone to keep");
  assert.match(lic, /^# PolyForm Shield License 1\.0\.0$/m);
  assert.ok(lic.includes("Any purpose is a permitted purpose, except for providing any product that competes with the software"), "the official Shield text is intact");
  assert.ok(!/MIT License|Sanad contributors/.test(lic), "no leftover of the old licence");
  // Every place that states the licence says the same thing.
  for (const f of ["README.md", "README.ar.md"]) { const t = rd(f); assert.ok(t.includes("PolyForm Shield") && t.includes("Seyofi Intelligent Core"), f + " states the licence and the holder"); assert.ok(!/\[MIT\]\(LICENSE\)/.test(t), f + " does not claim MIT"); }
  assert.ok(rd("THIRD_PARTY_NOTICES.md").includes("PolyForm Shield") && rd("CONTRIBUTING.md").includes("PolyForm Shield") && rd("brand/BRAND.md").includes("Seyofi Intelligent Core"));
  const tpl = rd("src/index.template.html");
  assert.ok(tpl.includes("Required Notice: Copyright (c) 2026 Seyofi Intelligent Core") && /<meta name="copyright"/.test(tpl) && /<meta name="author" content="Seyofi Intelligent Core">/.test(tpl), "the page carries the notice");
  for (const f of ["docs/MANUAL.en.md", "docs/MANUAL.ar.md"]) assert.ok(rd(f).includes("PolyForm Shield 1.0.0") && rd(f).includes("Seyofi Intelligent Core"), f + " ends with the licence note");
  const min = /(\d+)\.(\d+)/.exec(pkg.engines.node);
  assert.ok(Number(min[1]) >= 22, "node:sqlite (used by the tests) needs Node 22+");
  for (const w of ["ci.yml", "release.yml"]) {
    const y = rd(".github/workflows/" + w), v = /node-version:\s*(\d+)/.exec(y);
    assert.ok(v && Number(v[1]) >= Number(min[1]), `${w} uses a Node version that satisfies engines`);
  }
});

test("every relative link in the READMEs, guides and notices points at a file that exists", () => {
  for (const f of ["README.md", "README.ar.md", "CONTRIBUTING.md", "THIRD_PARTY_NOTICES.md", "vendor/README.md", "brand/BRAND.md"]) {
    const dir = path.dirname(f), txt = rd(f);
    const links = [...txt.matchAll(/\]\(([^)\s]+)\)/g), ...txt.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]);
    for (const l of links) {
      if (/^(https?:|mailto:|#)/.test(l) || l.startsWith("../../")) continue;       // external, anchor, or GitHub-relative (…/releases/latest)
      const target = l.split("#")[0]; if (!target) continue;
      assert.ok(exists(path.join(dir, target)), `${f} links to ${l}`);
    }
  }
});

test("README anchors that other files rely on exist", () => {
  assert.match(rd("CONTRIBUTING.md"), /^## Renaming the product$/m);
  assert.match(rd("README.md"), /^## Build and test$/m);
  assert.ok(rd("README.ar.md").includes("CONTRIBUTING.md#renaming-the-product") && rd("README.md").includes("CONTRIBUTING.md#renaming-the-product"));
});

test("the third-party notices cover every vendored file and the embedded font", () => {
  const n = rd("THIRD_PARTY_NOTICES.md"), v = rd("vendor/README.md");
  for (const f of fs.readdirSync(path.join(ROOT, "vendor")).filter(x => x.endsWith(".js"))) { assert.ok(n.includes(f), `notices mention ${f}`); assert.ok(v.includes(f), `vendor/README mentions ${f}`); }
  assert.match(n, /Cairo/); assert.match(n, /Open Font Licen[cs]e/);
  assert.match(n, /patched/i, "the jsPDF patch is disclosed");
});

test("build output and scratch files are ignored, source and generated docs are not", () => {
  const g = rd(".gitignore").split(/\r?\n/);
  for (const x of ["node_modules/", "dist/", "tests/e2e/.shots/"]) assert.ok(g.includes(x), `.gitignore lists ${x}`);
  for (const x of ["docs/", "docs/img/", "CHANGELOG.md", "brand/", "vendor/", "src/"]) assert.ok(!g.includes(x), `${x} must be committed`);
  assert.match(rd(".gitattributes"), /eol=lf/, "line endings are normalised so generated files compare equal on every OS");
});

test("README screenshots exist, are real PNGs and carry only invented data", () => {
  const imgs = ["dashboard-ar", "dashboard-en", "form-ar", "form-en", "site-visit-ar", "site-visit-en", "phone-en"];
  for (const i of imgs) { const b = fs.readFileSync(path.join(ROOT, "docs/img", i + ".png")); assert.equal(b.subarray(1, 4).toString(), "PNG", i); assert.ok(b.length > 10000, i + " is not empty"); }
  const s = rd("scripts/screenshots.mjs");
  assert.ok(s.includes("Sample Tower") && !/@[a-z0-9-]+\.[a-z]{2,}/i.test(s), "the screenshot script types invented data only (no e-mail addresses)");
});

test("CI runs the same checks as `npm test`, and the release is gated on them", () => {
  const ci = rd(".github/workflows/ci.yml"), rel = rd(".github/workflows/release.yml");
  for (const y of [ci, rel]) for (const step of ["npm ci", "npm run build", "git diff --exit-code -- docs CHANGELOG.md", "npm run test:unit", "npm run test:e2e"]) assert.ok(y.includes(step), `a workflow runs: ${step}`);
  assert.ok(rel.indexOf("npm run test:e2e") < rel.indexOf("action-gh-release"), "tests run before the release is created");
  assert.match(rel, /tags:\s*\["v\*"\]/);
});

test("the Pages site is the built dist/site (introduction page + live demo), and the READMEs link to both", () => {
  const p = rd(".github/workflows/pages.yml");
  assert.ok(p.includes("npm run build") && /path:\s*dist\/site\b/.test(p) && p.includes("actions/deploy-pages"), "the Pages workflow builds and publishes dist/site");
  assert.match(p, /workflow_dispatch/);
  for (const f of ["README.md", "README.ar.md"]) {
    const t = rd(f);
    assert.ok(t.includes("https://seyofi.github.io/sanad/?lang=") && t.includes("https://seyofi.github.io/sanad/app.html"), f + " links to the introduction page and to the live demo");
  }
  const b = rd("scripts/build.mjs");
  assert.ok(b.includes("build-site.mjs"), "`npm run build` also builds the site, so the tests and the workflow always see it");
  assert.equal(pkg.scripts.site, "node scripts/build-site.mjs"); assert.equal(pkg.scripts["site:serve"], "node scripts/serve-site.mjs");
  for (const f of ["site/content.json", "site/index.template.html", "site/landing.css", "site/landing.js", "scripts/build-site.mjs", "scripts/serve-site.mjs"]) assert.ok(exists(f), f + " exists");
});

test("the pre-commit hook runs the build, the manual check and the unit tests", () => {
  const h = rd(".githooks/pre-commit");
  assert.match(h, /^#!\/bin\/sh/); for (const c of ["build", "docs:check", "test:unit"]) assert.ok(h.includes(c), c);
  assert.equal(pkg.scripts.hooks, "node scripts/install-hooks.mjs"); assert.ok(exists("scripts/install-hooks.mjs"));
});

test("CHANGELOG.md is generated from features.json (both languages, every version)", () => {
  const F = JSON.parse(rd("features.json")), c = rd("CHANGELOG.md");
  for (const e of F.changelog) { assert.ok(c.includes(`### ${e.version} — ${e.date}`)); for (const L of ["ar", "en"]) for (const line of e[L]) assert.ok(c.includes("- " + line), line.slice(0, 40)); }
});

test("no personal data is committed with the project", () => {
  const skip = new Set(["node_modules", "dist", ".shots", ".git"]), hits = [];
  const walk = d => { for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
    if (skip.has(e.name)) continue; const rel = path.join(d, e.name);
    if (e.isDirectory()) walk(rel); else if (/\.(md|json|mjs|js|html|css|yml|svg|txt)$/.test(e.name) && !rel.startsWith("vendor")) {
      const t = rd(rel); if (/[\w.+-]+@(gmail|hotmail|outlook|yahoo)\.com/i.test(t)) hits.push(rel + ": e-mail address");
      const ph = privateHits(t); if (ph.length) hits.push(rel + ": words of the original company (hash " + ph + ")");
      if (!rel.startsWith("tests") && /\bSA\d{2}\s?\d{4}\s?[0-9A-Z]{4}\s?[0-9A-Z]{4}\s?[0-9A-Z]{4}\s?[0-9A-Z]{4}\b/.test(t)) hits.push(rel + ": IBAN");   // tests use invented/invalid IBANs on purpose
    } } };
  walk("."); assert.deepEqual(hits, []);
});
