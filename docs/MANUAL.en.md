# Sanad — User manual (version 1.0.0)

> Generated automatically from `features.json` and the form definitions — do not edit by hand (run `npm run docs`).

[العربية](MANUAL.ar.md)

## Contents

- [1. About the system](#overview)
- [2. Quick start](#start)
- [3. The forms](#forms)
- [4. Filling in a document](#editing)
- [5. Saving and editing](#saving)
- [6. Site Visit Report](#svr)
- [7. Printing and export](#export)
- [8. Records and search](#records)
- [9. The database and its integrity](#database)
- [10. Backup and restore](#backup)
- [11. Zoom, touch and phones](#zoom)
- [12. Language (Arabic – English)](#language)
- [13. Settings](#settings)
- [14. Keyboard shortcuts](#shortcuts)
- [15. FAQ](#faq)
- [16. This manual](#help)
- [17. What's new and release history](#about)

<a id="overview"></a>

## 1. About the system

Sanad is a procurement-forms and site-visit-report system that runs entirely in the browser — no internet and no server. Your documents are saved in a database on your own device, and you can print them or export them as PDF, Word and Excel.

This manual updates automatically with every release: each new feature is added to the features file, so it appears here and in the Help window inside the system.

**Privacy:** The system collects no data and contacts no server. Fonts and libraries are embedded in the file itself.

<a id="start"></a>

## 2. Quick start

1. Open the file `sanad.html` in Edge, Chrome or Safari (double-click it). Nothing to install, no internet needed.
2. On first run a welcome window appears: type your company name and your first project (optional) or press “Skip”. Everything can be changed later in Settings.
3. The dashboard appears. Click any form to start a new document, or press “New”.
4. Fill in the fields and press “Save” (or Ctrl+S). The document gets an automatic number such as `MR-2026-0001`.
5. Press “Export” to create PDF, Word or Excel, or “Print”.

> **Note:** The system starts completely empty: no company data, projects or documents are pre-filled. Everything you type stays on your device and is never sent to a server.

On small screens (phones and tablets) the list of forms lives in a side drawer: press the menu button to open it.

<a id="forms"></a>

## 3. The forms

The system includes 7 forms ready to print and export. Every document is numbered automatically as: form prefix + year + sequence (for example `MR-2026-0001`); the prefix and the starting sequence are set in [Settings](#settings).

### Material Requisition (MR)

The site asks procurement for the materials it needs: items, specifications, units, quantities, required date and priority. It is the starting point of a purchase order.

- **Form code**: `F-PRC-01`
- **Document number**: `MR-YYYY-0001`
- **Required fields**: MR No., Date, Project, Requested By
- **Sections**: Requested Items · Approvals
- **Table columns**: Item, Specification, Unit, Qty, Notes
- **Signatures**: Requested By, Site Engineer, Project Manager, Received by Procurement

> **Note:** When you create a purchase order you can import this request's items with one click.

### Purchase Order (PO)

An order to a supplier: items, quantities and unit prices, then subtotal, VAT and grand total, with payment and delivery terms.

- **Form code**: `F-PRC-02`
- **Document number**: `PO-YYYY-0001`
- **Can import from**: Material Requisition (MR)
- **Required fields**: PO No., Date, Project, Supplier, Currency
- **Sections**: Items · Approvals
- **Table columns**: Item, Specification, Unit, Qty, Unit Price, Total
- **Signatures**: Prepared by (Procurement), Reviewed by, Approved by, Supplier Acknowledgment

> **Note:** Totals are calculated for you and the VAT rate comes from Settings (15 % by default). The Excel file keeps live formulas.

### Goods Receipt Note (GRN)

Records the goods received on site against a purchase order: quantity per delivery note, quantity received and condition, plus a receiving checklist.

- **Form code**: `F-PRC-03`
- **Document number**: `GRN-YYYY-0001`
- **Can import from**: Purchase Order (PO)
- **Required fields**: GRN No., Date & Arrival Time, Project, Supplier, PO No.
- **Sections**: Received Materials · Receiving Checks · Signatures
- **Table columns**: Item, Qty per DN, Qty Received, Unit, Condition, Notes
- **Table columns**: Check, Result
- **Signatures**: Authorized Receiver, Driver / Supplier Rep., Site Engineer, Procurement

> **Note:** Import the items from the purchase order, then adjust only the received quantity.

### Authority Matrix

A table of approval authorities: action, responsible person, limit and approver, with a list of authorized signatories and their specimen signatures.

- **Form code**: `F-PRC-04`
- **Document number**: no serial number
- **Required fields**: Project, Effective Date, Prepared by
- **Sections**: Actions & Approval Limits · Authorized Signatories
- **Table columns**: Action, Responsible, Limit, Approver, Notes
- **Table columns**: Name, Position, Authority, Specimen Signature

> **Note:** This form has no serial number; exported files are named after the form and today's date.

### Custody Handover

Handing custody from one person to another: giver, receiver, purpose and period, the list of items and their condition, with a handover statement and signatures.

- **Form code**: `F-PRC-05`
- **Document number**: `HND-YYYY-0001`
- **Required fields**: Handover No., Date, Project, Handed over by, Handed over to, Purpose
- **Sections**: Custody Items Handed Over · Signatures
- **Table columns**: Description, Unit, Qty, Condition, Notes
- **Signatures**: Handed over by, Received by, Site Engineer, Approved by

> **Note:** The custody period can stay open with the “until no longer needed” option.

### Payment Order

A payment order to transfer money to a beneficiary: invoice number, description, amount, VAT and the amount in words, plus bank and IBAN details.

- **Form code**: `F-PRC-07`
- **Document number**: `PAY-YYYY-0001`
- **Can import from**: Purchase Order (PO)
- **Required fields**: Payment Order No., Date, Invoice No., Project Name, Beneficiary, Bank Name, IBAN
- **Sections**: Description & Amount · Bank Transfer Details · Signatories
- **Table columns**: Description, QTY, Unit price, Total Price
- **Signatures**: Procurement, Financial Department, Project Engineer, Executive Director

> **Note:** The IBAN is validated (SA + 22 digits with check digits). The language of “amount in words” is chosen in Settings.

### Site Visit Report

A multi-page site-visit report: introduction and summary, a table of observations, obstructions and required actions, site photos, recommendations and the next follow-up. New pages open automatically whenever a page fills up.

- **Form code**: `F-PRC-08`
- **Document number**: `SVR-YYYY-0001`
- **Required fields**: Report No., Visit Date, Project, Location / Buildings, Visit Subject, Submitted By
- **Sections**: Introduction & Visit Summary · Observations, Obstructions & Required Actions · Recommendation & Next Follow-up · Approvals
- **Table columns**: Area / Item, Observation / Obstruction, Required Action, Owner
- **Signatures**: Submitted by, Site Engineer, Project Manager, Approved by
- **Pages**: grows automatically onto extra pages

> **Note:** See [Site Visit Report](#svr) for the details of pages and photos.

<a id="editing"></a>

## 4. Filling in a document

### Typing and moving around

- Click any field and type. **Enter** moves to the next field and **Shift+Enter** to the previous one. In multi-line fields Enter adds a new line and **Ctrl+Enter** moves on.
- Tick boxes toggle with a click or the space bar. Some columns accept more than one option.
- The number is generated automatically (prefix, year and digits come from Settings) and the date starts as today.
- Required fields are checked on save: if one is missing the save is refused and the first missing field is highlighted.

### Calculations

- In the purchase order and payment order: line total = quantity × unit price, then subtotal, VAT (from Settings) and grand total.
- “Amount in words” is written automatically in Arabic, English or both, as set in Settings.
- The IBAN is validated: SA followed by 22 digits, including the check digits.

### Importing from an earlier document

- The “Import” button copies data from a saved document: a purchase order from a material requisition, and a goods receipt note or payment order from a purchase order. Project, items and supplier are carried over and the reference is recorded.

### Suggestions and smart fill

- While you type, suggestions from your earlier documents appear (supplier, project, unit, item…).
- Smart fill: picking an earlier supplier or beneficiary fills in the contact, bank and IBAN. Both can be turned off in Settings.

### Protection against loss

- The draft of an unsaved document is kept automatically; if the page closes unexpectedly the system offers to restore it on the next start.
- Leaving an edited, unsaved document asks you before discarding the changes.

### The ribbon

- On wide screens a Word-style ribbon (Home, Insert, Layout, Review, View) offers undo, formatting and zoom. Customize it (show/hide/reorder) with “Customize ribbon” and reset it to the default.

> **Note:** Text formatting is not available in multi-page reports (the Site Visit Report) because pages are laid out automatically.

<a id="saving"></a>

## 5. Saving and editing

- “Save” (or Ctrl+S) writes the document and its photos to the database in one step: either all of it is saved or none of it, so there is never a half-saved document.
- The status badge shows “Saved” or “Unsaved”.
- The number is unique per form: if yours is already used by another document the save is refused and the next free number is suggested.
- If you open the same document in two windows and change it in one, saving from the other asks whether to replace the saved version with yours, so another edit is never overwritten silently.
- If browser storage is full a message asks you to download a backup and delete old items.
- “Delete” moves the document to the **trash**, where it can be restored for 30 days, after which it is erased permanently together with its photos.

<a id="svr"></a>

## 6. Site Visit Report

### New pages open automatically

A site visit report is not limited to one page: whenever a page fills up, a new A4 page opens automatically — because of many observations, long text or many photos. Every page shows “Page X of N”.

- **Observations table**: type in the last row and a new empty row appears (up to 120 rows). The table heading repeats and the report details repeat at the top of every following page; a single row is never split across two pages.
- **Long text** (introduction, summary, recommendations): you type one continuous text and, when the field fills a page, the text carries on in the next page under a “(cont.)” label without being cut. If you delete the text the report goes back to one page.
- **Photos**: “Add photos” (select several), “Take photo” with the phone camera, or drag and drop or paste images onto the page. Photos are compressed automatically and laid out three per row, each with a caption, and can be moved earlier or later or removed (up to 200 photos).

### The visits log

Every saved report is listed in the “Site visits log”: search by location, subject or person, filter by project and date, see counts of visits, photos and findings, and export CSV and SQL. See [Records and search](#records).

> **Note:** Known limit: a single row of the observations table is not split between two pages, so one row should not be taller than a whole page.

<a id="export"></a>

## 7. Printing and export

### Formats

- **PDF**: for printing and sending; one A4 page for each sheet of the document, in normal or high quality.
- **Word (.docx)**: an editable file with its tables, signatures and photos.
- **Excel (.xlsx)**: keeps the live calculation formulas (line totals, subtotal, VAT) and the photos.
- “All three” creates every format. The file name is the document number.

### Printing

The “Print” button opens the browser print dialog: choose a printer or “Save as PDF”. Each sheet prints on its own A4 page and the system's tools do not appear in the print.

### Where do the files go?

- **On a computer** (Edge or Chrome): you can choose a “save folder” with its button; files are then saved there automatically next to the document file, or the system asks you each time, or they go to the Downloads folder.
- **On phones and tablets**: “Share / Save to…” lets you pick the place (Files, Drive, WhatsApp, mail…) or download directly.
- In Settings (“Export” tab) you choose the method, the formats exported automatically on save, and the PDF quality.

> **Note:** If the save folder is not connected, a “File ready” window offers “Download”, “Share” or “Choose where to save”.

<a id="records"></a>

## 8. Records and search

### The dashboard

The home page shows the number of documents, the totals of purchase orders and payment orders, the form tiles, the eight most recent documents and quick actions (New, Site visits, Records, Backup, Database, Settings).

### The records list

- Search by number, party, item or project, and filter by form.
- **Open** a document to edit it, **Duplicate** it to create a copy with a new number, or **Delete** it into the trash.
- In the trash: **Restore** (if its number has since been used the next number is suggested) or **Delete forever**. The trash empties itself after 30 days and you can also empty it by hand.

### The visits log

A table of every site-visit report with counters, filters and search, a “New visit” button, and CSV and SQL export.

### Export to Excel and SQL

- “Export register (Excel / CSV)” creates a table of all documents.
- “Export database (SQL)” creates an SQL file (a `documents` table and a `site_visits` table) that loads into any SQL database such as SQLite or PostgreSQL for analysis. To load it into MySQL or MariaDB, first run the command written at the top of the file (`NO_BACKSLASH_ESCAPES`).

<a id="database"></a>

## 9. The database and its integrity

### Where is your data kept?

In an **IndexedDB** database inside the browser on your device (named `sanad_db`): documents, photos, the trash and the activity log. There is no server, no account and no internet connection.

### What makes it robust?

- **Atomic transactions**: saving a document with its photos and the activity log happens completely or not at all.
- **Unique numbering** per form enforced by the database itself, so a number is never duplicated even with two windows open.
- **Revision numbers** prevent overwriting a change made in another window without you knowing.
- A **30-day trash** and an **activity log** (last 3000 operations) showing what was created, changed, deleted and restored.
- **Window sync**: two windows open on the system update each other automatically.
- **Integrity check and repair**: the “Database health” button checks records, photos and duplicate numbers, and repairs orphan photos and references to missing photos in one click. You can also request “protected storage” so the browser does not evict your data when the disk is low.

### Limits you should know

- It is a **local** database, not a server: it is not shared between devices automatically, and another browser or profile has its own separate database.
- Clearing the browser's “site data” deletes the database. So take a [backup](#backup) regularly.

<a id="backup"></a>

## 10. Backup and restore

### Backup

“Download backup” creates one JSON file holding the documents, photos, trash and settings, with an **integrity checksum** that detects any damage. The system reminds you every 7 days by default (adjustable).

### Restore

1. Press “Restore from backup” and choose the file.
2. If the file is damaged or incomplete a warning appears and you can cancel, so nothing is imported.
3. The system asks whether to use the backup's settings or keep yours.
4. A report shows how many documents were added, updated or left as they were.

- Restoring **never overwrites a newer document** with an older copy, never duplicates an existing document, and tells you which documents were not imported because their numbers are in use.
- Restoring the same file twice is safe.
- Backup files from the earlier version of the system can also be imported.

### Moving your data to another device

Download a backup on the first device, then restore it on the second.

### Documents of the earlier version

If documents are found in the browser's old storage, the system offers to move them into the database at start-up; you can also do it later from Settings (“Data” tab). The old copy is left untouched.

### Settings

“Export settings” and “Import settings” move your settings to another device, and “Restore default settings” resets them without touching documents.

### Erase everything

“Erase all documents and photos…” in the danger zone of Settings wipes the database after two separate confirmations. Settings stay. Download a backup first.

<a id="zoom"></a>

## 11. Zoom, touch and phones

- **+**, **−** and **Fit to width** buttons (the middle one shows the current percentage). The limits are 25 % and 400 %.
- On a computer: **Ctrl + mouse wheel**, or a pinch gesture on the trackpad, zooms around the pointer.
- On touch screens: **pinch with two fingers** to zoom in or out around your fingers, and move both fingers to pan. **Double-tap** a non-editable spot to zoom in on it, and double-tap again to return to fit.
- On a phone the A4 sheet is scaled to the screen width, the list of forms lives in a side drawer, and the page has no sideways scrolling.
- The zoom level you choose is kept while you edit and add pages, and “Fit to width” follows window resizing.

<a id="language"></a>

## 12. Language (Arabic – English)

- The language button in the top bar switches the interface between Arabic (right-to-left) and English (left-to-right) instantly, and your choice is remembered.
- On first run the browser's language is picked automatically, and you can also choose it in the welcome window.
- **Printed and exported forms are always bilingual** (Arabic + English) whatever the interface language.
- The language of “amount in words” is separate and set in Settings: Arabic, English or both.

<a id="settings"></a>

## 13. Settings

- **General**: interface language, language of amount in words, company name, projects (one per line) and the default project, your name (shown as “Prepared by”), the footer text, the VAT rate and the logo.
- **Numbering**: use the current year automatically, number of digits, show the year in the number, and a prefix and start number for each form. “Next number” = highest saved number + 1, never below the start number.
- **Forms**: hide the forms you do not use and rename signature boxes (one line per signer as “Arabic | English”, from 2 to 6).
- **Export**: the saving method on computer and phone, the automatic formats, and the PDF quality.
- **Data**: suggestions and smart fill, the backup reminder, document counts, the database check, importing documents of the earlier version, exporting/importing settings, resetting to defaults, and the danger zone.

> **Note:** Changing the prefix or year does not change the numbers of saved documents.

<a id="shortcuts"></a>

## 14. Keyboard shortcuts

- `Enter` — Next field (in multi-line fields: new line)
- `Shift+Enter` — Previous field
- `Ctrl+Enter` — Next field from inside a multi-line field
- `Ctrl+S` — Save the document
- `Ctrl+P` — Print
- `F1` — Open this manual
- `Ctrl + wheel` — Zoom in/out around the pointer

<a id="faq"></a>

## 15. FAQ

### Is my data sent anywhere?

No. The system is a single file that runs in the browser and everything is stored on your device. No accounts, servers or tracking.

### I opened the system in another browser and my documents are missing.

Each browser and profile has its own separate database. Open the system in the original browser, or move your data: download a backup there and restore it here.

### Can several people work on the same system?

Each device has its own database. To exchange work send the exported files (PDF, Word or Excel) or a backup file for the other person to restore; restoring merges documents without duplicating them and without overwriting newer ones.

### What if I clear the browser's data?

The database is deleted with it. Take backups regularly and request “protected storage” from the Database health window.

### PDF export is slow for a long report.

Each page is rendered as a high-quality image. Choose “Normal” PDF quality in Settings (Export tab) for smaller, faster files.

### A message says the number is already used.

Every number is unique within a form. Use the suggested number, or change the number by hand before saving.

### Can I add a new form from the interface?

Forms are defined in the code (the file src/js/02-forms.js). A developer can add a form and it automatically appears in the menus, exports and this manual. See CONTRIBUTING.md.

<a id="help"></a>

## 16. This manual

Open the manual with the “Help” button or the **F1** key. It has instant search across all sections and is shown in the interface language.

The manual is generated from the `features.json` file and from the form definitions, so it cannot fall behind the system: adding a feature or a form adds it to the manual (see CLAUDE.md for the update rule).

<a id="about"></a>

## 17. What's new and release history

### Version 1.0.0 — 2026-12-06

- Launch of Sanad: a procurement-forms and site-visit system (seven forms) in a single file that works offline.
- The Site Visit Report opens new pages automatically (for the table, long text and photos) with page numbers and a repeated header.
- A robust IndexedDB database: atomic transactions, unique numbering, revision numbers, a 30-day trash, an activity log, integrity check and repair, and window sync.
- Backup with an integrity check, safe restore, import of the earlier version's documents, and CSV and SQL export.
- A bilingual interface (Arabic – English) while printed forms stay bilingual.
- Touch zoom (pinch and double-tap) and desktop zoom (Ctrl+wheel), and a phone-friendly layout.
- An Arabic/English user manual that updates automatically with every release.
- The system starts completely empty with no private data.
- Fix: PDF export was broken in the original file because of an error in the embedded jsPDF library.
- Fix: amount-in-words grammar (“three riyals” now reads correctly in Arabic) and a today's-date error caused by UTC time.
- Hardened imports: a hand-edited or hostile settings file or backup can no longer stop the app from starting, replace another document's photos, or force a future modification date. A logo is accepted only as an embedded image.
- The browser itself now blocks any internet connection from the page (a Content-Security-Policy), and the exported SQL file contains no NUL bytes and carries a MySQL note at its top.
- Hardened saving: one save at a time (a double click no longer raises a false conflict message); anything typed or added while a save is running stays “unsaved” until it really is saved; the photos of a document deleted while open are stored again so they survive emptying the trash; Esc on the draft-recovery prompt no longer deletes the draft; restoring a backup brings back a photo the database lost without touching healthy ones; and a file that is not a settings file is refused instead of resetting the settings.
- Licence: PolyForm Shield 1.0.0 (© 2026 Seyofi Intelligent Core) — free to use, not to be used to provide a competing product; the licence notice appears at the end of the “What's new” chapter in the app and in the manual, and inside the page file itself.

### Licence

Sanad © 2026 Seyofi Intelligent Core, under the PolyForm Shield License 1.0.0: free to use, including inside companies and government bodies; you may change it for your own use; you may not use it to provide a product that competes with Sanad. For commercial or other uses, ask the owner for a licence. The embedded libraries and the Cairo font keep their own licences.
