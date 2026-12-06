// Finds every interface-text key the sources use, so tests/build can prove the dictionaries cover them.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const read = p => fs.readFileSync(path.join(ROOT, p), "utf8");

/** Keys used as t("a.b") in JS and data-i18n*="a.b" in the HTML template. Dynamic prefixes (t("a." + x)) are returned in `prefixes`. */
export function scanKeys() {
  const keys = new Set(), prefixes = new Set();
  for (const f of fs.readdirSync(path.join(ROOT, "src/js"))) {
    const s = read("src/js/" + f);
    for (const m of s.matchAll(/\bt\(\s*"([\w.-]+)"\s*\)/g)) keys.add(m[1]);
    for (const m of s.matchAll(/\bt\(\s*"([\w.-]+)"\s*,/g)) keys.add(m[1]);
    for (const m of s.matchAll(/\bt\(\s*`([\w.-]+)`/g)) keys.add(m[1]);
    for (const m of s.matchAll(/\bt\(\s*"([\w.-]+\.)"\s*\+/g)) prefixes.add(m[1]);
    // ternary keys: t(cond ? "a.b" : "a.c")
    for (const m of s.matchAll(/\bt\([^()"]*\?\s*"([\w.-]+)"\s*:\s*"([\w.-]+)"/g)) { keys.add(m[1]); keys.add(m[2]); }
  }
  for (const f of ["src/index.template.html"]) {
    for (const m of read(f).matchAll(/data-i18n(?:-\w+)?="([\w.-]+)"/g)) keys.add(m[1]);
  }
  return { keys: [...keys].sort(), prefixes: [...prefixes].sort() };
}
export const loadDict = lang => JSON.parse(read(`src/i18n/${lang}.json`));
