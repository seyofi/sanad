<p align="center"><img src="brand/logo-horizontal-en.svg" alt="Sanad · سند" height="84"></p>

<p align="center"><b>Procurement forms &amp; site visits — one file, no server, Arabic and English.</b><br>
<a href="README.ar.md">العربية</a> · <a href="docs/MANUAL.en.md">User manual</a> · <a href="docs/MANUAL.ar.md">دليل المستخدم</a> · <a href="brand/BRAND.md">Brand</a> · <a href="CHANGELOG.md">Changelog</a></p>

---

**Sanad** (سند — "voucher, deed, supporting document") is a bilingual procurement-forms system that lives in a **single HTML file** (`dist/sanad.html`, about 2.5 MB). Open it in a browser and work: no installation, no account, no internet, and nothing is sent anywhere.

> **Introduction page:** [seyofi.github.io/sanad](https://seyofi.github.io/sanad/?lang=en) — what Sanad does and why, in Arabic and English.
>
> **Try it now:** [seyofi.github.io/sanad/app.html](https://seyofi.github.io/sanad/app.html) — the live demo is the same single file. Everything you type stays in your own browser; the page sends nothing anywhere.
>
> **Licence in one line:** free to use, including inside a company; not to be reused to build a competing product ([PolyForm Shield](LICENSE)). To rename it for your own use see [CONTRIBUTING](CONTRIBUTING.md#renaming-the-product).

<p align="center"><img src="docs/img/dashboard-en.png" alt="The Sanad dashboard" width="860"></p>

## What it does

| | |
|---|---|
| **Seven forms** | Material Requisition · Purchase Order · Goods Receipt Note · Authority Matrix · Custody Handover · Payment Order · **Site Visit Report** |
| **Pages that grow** | The Site Visit Report opens a new A4 page whenever the findings table, a long note or the photos fill one — with page numbers and a repeated header. You can type a note of any length; it flows from page to page. |
| **Export** | Print, **PDF**, **Word** (.docx) and **Excel** (.xlsx) — real, editable files with the data, formulas, photos and your logo. |
| **A real database in the browser** | IndexedDB with atomic transactions, unique document numbers, revision numbers (so two windows never overwrite each other silently), a 30-day trash, an activity log, an integrity check with repair, and live sync between windows. |
| **Backups you can trust** | One-file backup with a checksum, a safe restore that checks the file before touching your data, CSV and SQL export, and import from the earlier version of the system. |
| **Arabic ⇄ English** | The whole interface switches (direction included). Printed forms stay bilingual. |
| **Touch zoom** | Pinch and double-tap on phones and tablets; Ctrl + wheel and `+`/`-` on a computer. 25 %–400 %. |
| **Starts empty** | No company, no people, no prices, no sample records. A first-run wizard asks for your company details (or skip it). |
| **A manual that cannot go stale** | The Arabic/English user manual is generated from [`features.json`](features.json) and checked against the interface on every build: add a button without documenting it and the build fails. |

<p align="center"><img src="docs/img/site-visit-en.png" alt="The Site Visit Report" width="420"> &nbsp; <img src="docs/img/phone-en.png" alt="Sanad on a phone" width="190"></p>

## Use it

1. Download **`sanad.html`** from the [latest release](../../releases/latest) (or build it — below).
2. Double-click it. It is developed and tested in Microsoft Edge (Chromium); Chrome behaves the same. Firefox and Safari have **not** been tested. Only Chromium browsers can also mirror your data into a folder you choose.
3. Press **Dashboard → New document**, or pick a form from the list.

Your documents are stored **in that browser profile on that computer**. Use **Backup** regularly — the app reminds you — and keep the file somewhere safe.

### Honest limits

- **There is no server database.** "Database" here means the browser's IndexedDB: strong and safe (see the Database section of the manual), but private to one browser profile. To move data to another computer, use Backup → Restore. If you need many people editing one shared database, that needs a server, which this project deliberately does not have.
- Clearing the browser's site data deletes the database — that is why backups exist.
- A single row of the findings table taller than a whole page is not split across pages.
- Text formatting from the ribbon (bold, size…) is switched off on the Site Visit Report, whose long notes are paginated.

## Build and test

Requires **Node.js 22.13 or newer** (the tests use the built-in `node:sqlite`) and, for the browser tests, Microsoft Edge or Google Chrome.

```powershell
npm ci
npm run build        # → dist/sanad.html  (also regenerates the manual and CHANGELOG.md)
npm test             # build + manual up to date + unit tests + browser end-to-end tests
```

| Command | What it does |
|---|---|
| `npm run build` | Inlines `src/`, `vendor/`, the fonts and the translations into `dist/sanad.html` and regenerates `docs/` and `CHANGELOG.md` |
| `npm run docs:check` | Fails if the generated manual files are out of date, or `features.json` and the interface disagree |
| `npm run test:unit` | Pure-logic tests: calculations, numbering, pagination, settings, database, export data, i18n, build, manual, brand |
| `npm run test:e2e` | Drives the built file in a real browser: every form, export, flow, zoom, help, accessibility. Set `PW_CHANNEL=chrome` to use Chrome instead of Edge |
| `npm run site` | Builds `dist/site/`: the introduction page, the live demo (`app.html`) and the manual. `npm run build` does this too |
| `npm run site:serve` | Serves `dist/site/` at http://127.0.0.1:4173/ for a look before publishing |
| `npm run screenshots` | Re-creates the images in `docs/img/` from the built app |
| `npm run brand` | Re-creates the logo files and brand board from `brand/brand.json` |
| `npm run hooks` | Turns on the pre-commit check in `.githooks/` |

### Repository map

```
src/js/        the application, in numbered modules (00-core … 15-app-ui)
src/css/       styles, in numbered files
src/i18n/      ar.json, en.json — the same keys in both (a test enforces it)
features.json  SOURCE OF TRUTH for the user manual (Arabic + English) and the changelog
docs/          generated manual (MANUAL.ar.md, MANUAL.en.md, manual.html) and screenshots
brand/         visual identity: logo files, colours, brand board, guide
site/          the introduction page (GitHub Pages): content.json (Arabic + English), template, CSS, JS
vendor/        third-party libraries, as-is (see vendor/README.md)
scripts/       build, manual generator, brand and screenshot tools
tests/         unit/ (node:test) and e2e/ (Playwright + Edge)
```

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). In short: every change to what the program does updates [`features.json`](features.json) in **both** languages and adds a changelog line, and `npm test` must pass.

## Licence

Sanad is **source-available** under the [PolyForm Shield License 1.0.0](LICENSE) — © 2026 Seyofi Intelligent Core. It is not an OSI "open source" licence.

- **You may** use it for free, including inside a company or a government body, read the code, and change it for your own use.
- **You may not** use it to provide a product that competes with Sanad (for example, reselling it or repackaging it as your own forms product).
- **Commercial or other uses:** ask the licensor for a separate licence.
- The name "Sanad / سند" and the logo in [`brand/`](brand/BRAND.md) identify the original product; they are not licensed for use on a different product.
- Contributions are accepted under the same licence.

Third-party components and the Cairo font keep their own licences: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
