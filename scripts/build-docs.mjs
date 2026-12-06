// Generate (or verify) the user manual files: docs/MANUAL.ar.md, docs/MANUAL.en.md, docs/manual.html
//   node scripts/build-docs.mjs          write them
//   node scripts/build-docs.mjs --check  exit 1 when they are out of date or features.json disagrees with the code
import { buildManual, writeDocs, staleDocs } from "./lib/manual.mjs";

try {
  const m = buildManual();
  if (process.argv.includes("--check")) {
    const stale = staleDocs(m);
    if (stale.length) { console.error("The manual is out of date: " + stale.join(", ") + "\nRun `npm run docs` (or `npm run build`) and commit the result."); process.exit(1); }
    console.log("manual: up to date (" + Object.keys(m.files).length + " files, version " + m.version + ")");
  } else {
    console.log("manual: wrote " + writeDocs(m).join(", "));
  }
} catch (e) { console.error(e.message); process.exit(1); }
