# Sanad — notes for AI coding assistants

Single-file offline bilingual (Arabic/English) procurement-forms app. Built from `src/` into `dist/sanad.html` by `scripts/build.mjs`. Read `CONTRIBUTING.md` and `README.md` first; this file is the short version of the rules that are easy to forget.

## Rules

1. **Every user-visible change updates `features.json` in BOTH languages**, adds a `changelog` line (bump the version in `package.json` *and* `features.json` for a release), and updates `src/i18n/ar.json` + `en.json` with identical keys. The manual (`docs/`), the in-app Help and `CHANGELOG.md` are **generated** — never edit them by hand; run `npm run build`.
2. Finish by running **`npm test`** and report the real numbers. Do not weaken or skip a test to make it pass; a test that needs changing is a finding to mention.
3. Data goes only through the IndexedDB layer in `src/js/04-db.js`. Never use `localStorage` for documents. Keep `sanad_db` and the `sanad-…` file markers unchanged (existing users' data and backups depend on them).
4. No runtime network calls, no new runtime dependencies. Third-party code goes in `vendor/` with a licence entry in `THIRD_PARTY_NOTICES.md`.
5. The JS files in `src/js/` are concatenated into **one classic script** (top-level `let`/`const` are shared). They are not ES modules.
6. Brand tokens live in `brand/brand.json` and `src/css/01-base.css` and must agree (a unit test checks it). Run `npm run brand` after changing the brand.
7. The user's private data must never enter the repository: the app starts empty; screenshots use invented data only (`npm run screenshots`).
8. The introduction page lives in `site/`: every text is in `site/content.json` in BOTH languages (the build refuses a missing, unused or wrong-script text), the page has a strict Content-Security-Policy (no inline script or style, no outside address), and what it says about the product (forms, prefixes, VAT, colours) is checked against the code by `tests/unit/site.test.mjs`. `npm run build` also builds `dist/site/` (the Pages site: `index.html` + `app.html`); publish it by running the "Live demo" workflow after a release.

## Gotchas learned the hard way

- Editing regexes or template strings through a shell heredoc loses backslashes — use the editor tools for those files.
- `contenteditable` text on paginated forms (Site Visit Report) is split into `data-part` pieces; always read it back with `partsRead()`, never with `innerText` of one piece.
- On phones the form list is a drawer: tests must open it before clicking the list.
- The Windows machine used for development has Edge, not Chrome: browser tests default to `msedge`; CI uses `PW_CHANNEL=chrome`.
