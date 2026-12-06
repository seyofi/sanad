# Third-party notices

Sanad's own code is © 2026 Seyofi Intelligent Core under the [PolyForm Shield License 1.0.0](LICENSE). The components listed here are **not** covered by that licence; each keeps the licence shown below.

Sanad is a single HTML file. The libraries and the font below are **embedded in it** (`npm run build` inlines them from `vendor/` and `assets/`), so a copy of each licence travels with the code that uses it. Nothing is downloaded at run time.

| Component | Version | Licence | Used for | Where |
|---|---|---|---|---|
| [html2canvas](https://html2canvas.hertzen.com) | 1.4.1 | MIT | Rendering a form page to an image for PDF export | `vendor/html2canvas.min.js` |
| [jsPDF](https://github.com/parallax/jsPDF) | 2.5.2 | MIT | Building the PDF file | `vendor/jspdf.umd.min.js` — **patched**, see [`vendor/README.md`](vendor/README.md) |
| [docx](https://github.com/dolanmiu/docx) | as vendored (the minified file carries no version stamp) | MIT | Building the Word (.docx) file | `vendor/docx.min.js` |
| [ExcelJS](https://github.com/exceljs/exceljs) | build dated 19-10-2023 | MIT | Building the Excel (.xlsx) file | `vendor/exceljs.min.js` |
| [Cairo](https://fonts.google.com/specimen/Cairo) (Mohamed Gaber, Accademia di Belle Arti di Urbino) | 400 / 600 / 700 | SIL Open Font Licence 1.1 | Arabic and Latin text, on screen and in documents | `assets/fonts/Cairo-*.ttf`, embedded as base64 (and served as plain files by the introduction page, `dist/site/fonts/`) |

Development-only tools (not shipped inside `dist/sanad.html`): [opentype.js](https://github.com/opentypejs/opentype.js) (MIT, converts text to outlines for the logo files), [Playwright](https://playwright.dev) (Apache-2.0), [fake-indexeddb](https://github.com/dumbmatter/fakeIndexedDB) (Apache-2.0), [fflate](https://github.com/101arrowz/fflate) (MIT) and [Prettier](https://prettier.io) (MIT). Their exact versions are pinned in `package-lock.json`.

## Licence texts

### MIT (html2canvas, jsPDF, docx, ExcelJS)

Each library is © its respective authors and is distributed under the MIT licence:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

The copyright lines are kept in the header comment of each file in `vendor/` (html2canvas: © 2022 Niklas von Hertzen; jsPDF: © 2010–2021 James Hall and 2015–2021 yWorks GmbH).

### SIL Open Font License 1.1 (Cairo)

The Cairo font may be used, studied, copied, merged, embedded, modified, redistributed and sold, provided that it is not sold by itself and that the licence and copyright notice are kept. The full licence is at <https://openfontlicense.org/open-font-license-official-text/>. The font files are embedded unmodified.

> **Before publishing:** the table above is based on the file headers and on the libraries' public licences at the time of writing. Re-check it whenever a library is updated.
