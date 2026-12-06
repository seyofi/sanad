# Changelog · سجل التغييرات

> Generated from `features.json` — do not edit by hand (run `npm run docs`). ملف مولَّد تلقائيًا من `features.json`.

## English

### 1.0.0 — 2026-12-06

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

<div dir="rtl">

## العربية

### 1.0.0 — 2026-12-06

- إطلاق «سند»: نظام نماذج المشتريات وتقارير الزيارات (سبعة نماذج) في ملف واحد يعمل دون إنترنت.
- تقرير زيارة الموقع يفتح صفحات جديدة تلقائيًا (للجدول والنصوص الطويلة والصور) مع ترقيم الصفحات وتكرار الرأس.
- قاعدة بيانات IndexedDB قوية: معاملات ذرّية، ترقيم فريد، أرقام مراجعة، سلة 30 يومًا، سجل نشاط، فحص وإصلاح، ومزامنة النوافذ.
- نسخ احتياطي بفحص سلامة، واستعادة آمنة، واستيراد مستندات النسخة السابقة، وتصدير CSV وSQL.
- واجهة بلغتين (عربي – English) مع بقاء النماذج المطبوعة ثنائية اللغة.
- تكبير وتصغير باللمس (القرص والنقر المزدوج) وبالحاسوب (Ctrl+عجلة)، وتخطيط مناسب للهاتف.
- دليل مستخدم عربي/إنجليزي يتحدّث تلقائيًا مع كل إصدار.
- النظام يبدأ فارغًا تمامًا بلا بيانات خاصة.
- إصلاح: تصدير PDF كان معطّلًا في النسخة الأصلية بسبب خطأ في مكتبة jsPDF المضمَّنة.
- إصلاح: تفقيط «ثلاثة ريال» صار «ثلاثة ريالات سعودية»، وخطأ تاريخ اليوم بالتوقيت العالمي.
- تحصين الاستيراد: ملف إعدادات أو نسخة احتياطية معدّلة يدويًا أو خبيثة لم يعد يستطيع تعطيل النظام عند التشغيل، ولا استبدال صور مستند آخر، ولا فرض تاريخ تعديل مستقبلي. والشعار يُقبل صورة مضمَّنة فقط.
- المتصفح نفسه يمنع أي اتصال بالإنترنت من الصفحة (سياسة أمان CSP)، وملف SQL المصدَّر لا يحتوي بايتات NUL ويحمل تنبيه MySQL في أوله.
- تحصين الحفظ: حفظ واحد في كل مرة (النقر المزدوج لا يسبّب رسالة تعارض كاذبة)، وما كُتب أو أُضيف أثناء الحفظ يبقى «غير محفوظ» حتى حفظه فعلًا، وصور مستند حُذف وهو مفتوح تُحفظ من جديد فلا تضيع عند تفريغ السلة، ومفتاح Esc في رسالة استرجاع المسودة لا يحذفها، والاستعادة من نسخة احتياطية تُرجع صورة فقدتها قاعدة البيانات دون أن تمسّ الصور السليمة، وملف ليس ملف إعدادات يُرفض بدل أن يعيد الإعدادات إلى الافتراضي.
- الترخيص: PolyForm Shield 1.0.0 (© 2026 Seyofi Intelligent Core) — الاستخدام مجاني ويُمنع استخدامه لتقديم منتج منافس؛ ويظهر إشعار الترخيص في آخر فصل «ما الجديد» داخل التطبيق وفي الدليل وفي ملف الصفحة نفسه.

</div>
