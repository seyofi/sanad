# vendor/

Third-party libraries, committed as-is so the build is reproducible and works offline (no `npm install` is needed to *build* the app — only to run the tests and the brand/screenshot scripts). Licences: [`../THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md).

| File | Library |
|---|---|
| `html2canvas.min.js` | html2canvas 1.4.1 |
| `jspdf.umd.min.js` | jsPDF 2.5.2 (patched) |
| `docx.min.js` | docx |
| `exceljs.min.js` | ExcelJS (build dated 19-10-2023) |

## The one local change — `jspdf.umd.min.js`

The copy of jsPDF inside the original single-file application contained a **raw line break inside a string literal** (`"border: 0;}  <LF></style><body><iframe…"`). That is a syntax error, so the whole library failed to load and **PDF export never worked** in the original. The upstream 2.5.2 build has the escape sequence `\n` there.

`scripts/vendor-fix.mjs` restores it (idempotent) and checks that every file in this folder parses:

```powershell
node scripts/vendor-fix.mjs
```

The unit tests (`tests/unit/build.test.mjs`) and the PDF end-to-end tests fail if the patch is ever lost, for example after replacing the file with a fresh copy that has the same problem.

## Updating a library

1. Replace the file with the new minified build.
2. Run `node scripts/vendor-fix.mjs` — it must print `ok` for every file.
3. Update the version in [`../THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md).
4. Add a line to the `changelog` in `features.json`, then run `npm test` (the export tests open the generated PDF, Word and Excel files and check their contents).
