// The jsPDF copy embedded in the original single-file app contained a raw line break inside a
// string literal ("border: 0;}  <LF></style>…"), which is a syntax error: the whole library failed
// to load, so PDF export could never work. The upstream 2.5.2 build has the escape sequence \n there.
// This script restores it (idempotent) and checks that every vendored library parses.
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { ROOT } from "./i18n-scan.mjs";

const file = path.join(ROOT, "vendor", "jspdf.umd.min.js");
let s = fs.readFileSync(file, "utf8");
const BROKEN = "border: 0;}  \n</style><body><iframe";
const FIXED = "border: 0;}  \\n</style><body><iframe";
if (s.includes(BROKEN)) { s = s.split(BROKEN).join(FIXED); fs.writeFileSync(file, s); console.log("jspdf: restored the \\n escape"); }

let bad = 0;
for (const f of fs.readdirSync(path.join(ROOT, "vendor")).filter(x => x.endsWith(".js"))) {
  try { new vm.Script(fs.readFileSync(path.join(ROOT, "vendor", f), "utf8"), { filename: f }); console.log("ok   ", f); }
  catch (e) { bad++; console.log("FAIL ", f, e.message); }
}
process.exit(bad ? 1 : 0);
