// Build: src/ + vendor/ + assets/  →  dist/sanad.html  (one self-contained offline file)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT } from "./i18n-scan.mjs";

const p = (...a) => path.join(ROOT, ...a);
const rd = f => fs.readFileSync(p(f), "utf8");
const pkg = JSON.parse(rd("package.json"));

/** Inline-script safe: a literal "</script" would end the element early. */
const safeScript = s => s.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");

function fontsCss() {
  const faces = [[400, "Cairo-400.ttf"], [600, "Cairo-600.ttf"], [700, "Cairo-700.ttf"]];
  return faces.map(([w, f]) => `@font-face{font-family:"Cairo";font-style:normal;font-weight:${w};font-display:swap;src:url(data:font/ttf;base64,${fs.readFileSync(p("assets/fonts", f)).toString("base64")}) format("truetype");}`).join("\n");
}

/** The inside of brand/logo-mark.svg (the single source of the mark), for the in-page <symbol>. */
function markInner() {
  return rd("brand/logo-mark.svg").replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>[\s\S]*$/, "").replace(/<title>[\s\S]*?<\/title>/, "").trim();
}

function favicon() {
  const svg = rd("brand/logo-mark.svg").replace(/\s+/g, " ").trim();
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

export async function build({ outFile = p("dist", "sanad.html"), writeFiles = true } = {}) {
  const cssFiles = fs.readdirSync(p("src/css")).filter(f => f.endsWith(".css")).sort();
  const css = cssFiles.map(f => rd("src/css/" + f)).join("\n");
  const jsFiles = fs.readdirSync(p("src/js")).filter(f => f.endsWith(".js")).sort();
  const i18n = { ar: JSON.parse(rd("src/i18n/ar.json")), en: JSON.parse(rd("src/i18n/en.json")) };
  const { buildManual, writeDocs } = await import("./lib/manual.mjs");
  const manual = buildManual();                 // throws when features.json and the interface disagree
  if (writeFiles) writeDocs(manual);            // docs/MANUAL.*.md and docs/manual.html always match this build
  const meta = { version: pkg.version, name: "Sanad" };

  const prelude = `"use strict";\nconst I18N_DATA=${JSON.stringify(i18n).replace(/</g, "\\u003c")};\nconst MANUAL_DATA=${JSON.stringify(manual.app).replace(/</g, "\\u003c")};\nconst APP_META=${JSON.stringify(meta)};\n`;
  const app = prelude + jsFiles.map(f => `/* ===== ${f} ===== */\n` + rd("src/js/" + f)).join("\n");
  const vendorOrder = ["html2canvas.min.js", "jspdf.umd.min.js", "docx.min.js", "exceljs.min.js"];
  const vendor = vendorOrder.map(f => `<script>/* ${f} */\n${safeScript(rd("vendor/" + f))}\n</script>`).join("\n");

  let html = rd("src/index.template.html");
  html = html.replace("{{FAVICON}}", () => favicon())
    .replace("{{MARK}}", () => markInner())
    .replace("/*{{FONTS}}*/", () => fontsCss())
    .replace("/*{{CSS}}*/", () => css)
    .replace("<!--@VENDOR-->", () => vendor)
    .replace("/*{{APP}}*/", () => safeScript(app));
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, html);
  return { outFile, bytes: Buffer.byteLength(html), jsFiles, cssFiles };
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] || "")) {
  const r = await build();
  console.log(`built ${path.relative(ROOT, r.outFile)} — ${(r.bytes / 1048576).toFixed(2)} MB · ${r.jsFiles.length} js · ${r.cssFiles.length} css`);
  const { buildSite } = await import("./build-site.mjs");   // the introduction page + live demo folder (dist/site), which contains a copy of the app
  const s = buildSite({ appFile: r.outFile });
  console.log(`built ${path.relative(ROOT, s.outDir)} — ${s.files} entries (the introduction page, the live demo and the manual)`);
}
