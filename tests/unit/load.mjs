// Loads the application's pure modules into an isolated Node `vm` context (no browser needed).
import vm from "node:vm";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";

/** Objects created inside the vm have a foreign prototype: compare them as plain JSON. */
export const plain = x => JSON.parse(JSON.stringify(x));
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rd = f => fs.readFileSync(path.join(ROOT, f), "utf8");

export const LOGIC = ["00-core", "01-i18n", "02-forms", "03-settings", "04-db", "05-paginate", "06-calc", "12-dataexport"];

export function memoryStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, clear: () => m.clear(), _m: m };
}

/** Fresh context with its own empty IndexedDB (a unique fake-indexeddb instance per call). */
export async function load(files = LOGIC, extra = {}) {
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, Blob, URL, structuredClone, TextEncoder, Date, Math, JSON,
    navigator: { language: "ar-SA" }, localStorage: memoryStorage(), indexedDB: new IDBFactory(), IDBKeyRange,
    I18N_DATA: { ar: JSON.parse(rd("src/i18n/ar.json")), en: JSON.parse(rd("src/i18n/en.json")) },
    ...extra
  });
  for (const f of files) vm.runInContext(rd(`src/js/${f}.js`), ctx, { filename: `${f}.js` });
  const get = name => vm.runInContext(name, ctx);
  const run = code => vm.runInContext(code, ctx);
  return { ctx, get, run };
}
