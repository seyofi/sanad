# Contributing

Thank you for helping. This project is small on purpose: one HTML file, no server, no runtime dependencies. The rules below keep it that way and keep the **user manual, the interface and the tests telling the same story**.

## Set up

Node.js **22.13+** and Microsoft Edge or Google Chrome (for the browser tests).

```powershell
npm ci
npm run hooks      # optional: run the quick checks before every commit
npm test           # build + manual check + unit tests + browser tests
```

Set `PW_CHANNEL=chrome` if you use Chrome rather than Edge for the browser tests.

## The rule that matters: change a feature → update `features.json`

[`features.json`](features.json) is the **single source of truth for the Arabic/English user manual**. The in-app Help, `docs/MANUAL.*.md`, `docs/manual.html` and `CHANGELOG.md` are generated from it (plus the form definitions in `src/js/02-forms.js`), so they update themselves — but only if you describe the change there.

For every user-visible change:

1. Edit the feature's text in `features.json` in **both** languages (`ar` and `en`). If it is a new feature, add it; list every new button or dialog `id` in its `ui` array.
2. Add a line to the top `changelog` entry — or start a new entry and **bump the version** in `package.json` and `features.json` (they must match; the build checks).
3. Add the new text to `src/i18n/ar.json` **and** `src/i18n/en.json`. A test fails if the two files do not have identical keys, or if a visible string is hard-coded.
4. Run `npm test`. The build refuses to continue when:
   - a button or dialog in the page is not described by any feature, or a feature names an `id` that no longer exists;
   - the Arabic and English manuals do not have the same structure;
   - a form has no description, or a link in the manual points nowhere;
   - the generated files in `docs/` or `CHANGELOG.md` are out of date (run `npm run build` and commit the result).

## Code

- `src/js/` is a set of numbered files concatenated into **one classic script** (not ES modules). Top-level `let`/`const` are shared between files on purpose. Keep one concern per file; add a new number rather than growing a file past a few hundred lines.
- No runtime dependencies and no network calls. Anything the app needs is embedded by `scripts/build.mjs`. A new third-party file goes in `vendor/` with an entry in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) and [`vendor/README.md`](vendor/README.md).
- Every piece of user data goes through the database layer (`src/js/04-db.js`): atomic transactions, unique numbers, revision checks. Do not write documents to `localStorage`.
- Printed documents stay bilingual; only the application chrome follows the interface language.
- Arabic and English must both be checked: right-to-left layout, and numbers (always Latin digits, left-to-right).

## The introduction page

`site/` is the page people see first at `https://seyofi.github.io/sanad/`. Every text is in `site/content.json` in **both** languages; `site/index.template.html` only names the keys (`{{t:key}}`). `npm run build` (or just `npm run site`) turns it into `dist/site/`, and `npm run site:serve` lets you look at it at http://127.0.0.1:4173/ (add `?lang=ar` or `?lang=en`). The page has a strict Content-Security-Policy: no inline script or style attributes, nothing loaded from outside. What it says about the product is checked against the code (form prefixes, VAT rate, brand colours), so change the page when the product changes. After a release, run the **Live demo** workflow (Actions → Live demo → Run workflow) to publish it.

## Tests

| Where | What | Notes |
|---|---|---|
| `tests/unit/` | Pure modules loaded in `vm` (calculations, numbering, pagination, settings), the database against `fake-indexeddb` and `node:sqlite`, i18n parity, the build, the manual, the brand | Fast; run on every change |
| `tests/e2e/` | The **built** `dist/sanad.html` in a real browser, as a person would use it | `npm run build` first (the `npm test` script does) |

A bug fix starts with a failing test. A test that has to be skipped or loosened to pass is a finding, not a fix — say so in the pull request.

## Licence of contributions

Sanad is under the [PolyForm Shield License 1.0.0](LICENSE). By opening a pull request you agree that your contribution is licensed under the same terms and that you have the right to contribute it. Do not paste code from other projects unless its licence allows that and you add it to [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

## Pull requests

Use the template: what changed, which features/manual entries were updated, and that `npm test` passed. Keep a PR to one topic. Screenshots (`npm run screenshots`) help when the interface changes.

## Renaming the product

"Sanad / سند" is the product's name. Under the [licence](LICENSE) you may change the software for your own use, but a renamed copy must not be offered as a competing product. To rename it for your own use:

1. Replace the display name in `package.json` (`name`), `src/index.template.html` (title), `src/i18n/*.json`, `features.json`, `scripts/build.mjs` (`APP_META`), `scripts/lib/manual.mjs`, `scripts/brand.mjs`, `brand/brand.json`, the READMEs, and the tests that assert the name.
2. Run `npm run brand` to regenerate the logo files, icons and social preview, then `npm run build` and `npm run screenshots`.
3. **Do not rename the internal identifiers** `sanad_db` (the IndexedDB name) and the `sanad-…` markers inside backup/settings files. Changing them would hide existing users' data from the new version and make old backup files unreadable. If you must, write a migration first.

## Security

The app never sends data anywhere, so the main risks are (a) corrupting or losing a user's documents and (b) script injection through document text. Please report either privately to the maintainers rather than in a public issue, with the steps to reproduce.
