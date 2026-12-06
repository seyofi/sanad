# Sanad · سند — visual identity / الهوية البصرية

> A proposed identity. Everything below is also encoded in [`brand.json`](brand.json) and in the CSS variables of the app, and a test keeps the three in agreement.
>
> هوية مقترحة. كل ما يلي مُرمَّز أيضًا في [`brand.json`](brand.json) وفي متغيرات CSS للنظام، ويتأكد اختبار آلي من اتفاق الثلاثة.

![Brand board](brand-board.png)

## 1. Idea / الفكرة

**EN** — *Sanad* (سند) is the Arabic word for a **voucher, a deed, a supporting document** — and also for **support**, something you can lean on. A procurement system is made of exactly these: documents that prove a request, an order, a receipt, a payment. The identity borrows from the paper they live on: the **voucher book**. Stamp-ink indigo, a red **serial number**, ledger paper, and a green tick when something is verified.

**AR** — «سند» في العربية هو **الوثيقة المُثبِتة** (سند القبض، سند الصرف، سند الملكية)، وهو أيضًا **الدعم** الذي يُستند إليه. ونظام المشتريات مبنيّ على هذا بالضبط: مستندات تُثبت الطلب والأمر والاستلام والدفع. فاستمدّت الهوية روحها من الورق الذي تعيش عليه: **دفتر السندات** — حبر ختم نيلي، ورقم تسلسلي أحمر، وورق دفتر، وعلامة خضراء حين يُعتمد المستند.

## 2. The mark / العلامة

![Mark](logo-mark.svg)

**EN** — A geometric **س** (seen). Three upright strokes — the letter's teeth, but also the **tally marks of a ledger** and the **stubs of a voucher book** — sit on a baseline that sweeps into a bowl, like a tray that holds the papers. The **red dot** is the serial-number stamp: the one thing that is always unique on every document.

**AR** — حرف **س** هندسي. ثلاث «أسنان» رأسية هي أسنان الحرف نفسها، وهي أيضًا **عدّادات الدفتر** و**أعقاب دفتر السندات**، فوق خط ينحني في وعاء كأنه صينية تحمل الأوراق. و**النقطة الحمراء** ختم الرقم التسلسلي: الشيء الفريد في كل مستند.

| File | Use |
|---|---|
| [`logo-mark.svg`](logo-mark.svg) | Primary mark — app icon, favicon, avatar |
| [`logo-mark-mono.svg`](logo-mark-mono.svg) | One colour (ink) — stamps, fax, engraving |
| [`logo-mark-reversed.svg`](logo-mark-reversed.svg) | On dark backgrounds |
| [`logo-horizontal-en.svg`](logo-horizontal-en.svg) · [`logo-horizontal-ar.svg`](logo-horizontal-ar.svg) | Mark + name + tagline, for headers and documents |
| [`png/`](png) | Ready-made PNGs: icons (16–512), Apple touch icon, social preview |

**Clear space / المساحة المحيطة** — keep at least **¼ of the mark's height** free on all sides. **Minimum size / الحد الأدنى** — 16 px (screen), 8 mm (print).

**Don't / تجنّب** — recolour the tile · stretch or rotate · move the red dot · place the mark on busy photos · add shadows or gradients. لا تُغيّر ألوان البلاطة، ولا تمطّ العلامة أو تُدِرها، ولا تنقل النقطة الحمراء، ولا تضعها على صور مزدحمة، ولا تضف ظلالًا أو تدرّجات.

## 3. Colour / اللون

| Name | Hex | CSS | Role (EN) | الدور (AR) |
|---|---|---|---|---|
| **Ink** | `#232C86` | `--ink` | Primary: stamp ink | الأساسي: حبر الختم |
| **Ink deep** | `#141A52` | `--ink-deep` | Headings, dark backgrounds | العناوين والخلفيات الداكنة |
| **Ink soft** | `#E8EAF8` | `--ink-soft` | Soft tint | تظليل خفيف |
| **Serial red** | `#D2392C` | `--serial` | Accent: shapes and the dot | التمييز: الأشكال والنقطة |
| **Serial ink** | `#BF2F23` | `--serial-ink` | Red for small text (≥ 4.5:1) | الأحمر للنصوص الصغيرة |
| **Paper** | `#F3F5F9` | `--paper` | Ledger paper | ورق الدفتر |
| **Verified** | `#177A5B` | `--ok` | Done, saved, approved | تم / محفوظ / معتمد |
| **Caution** | `#B4541A` | `--warn` | Needs attention | يحتاج انتباهًا |
| **Gray** | `#5A6275` | `--gray` | Secondary text | نص ثانوي |

**Proportion / النسبة** — ~70 % paper and white, ~20 % ink and ink deep, ~8 % neutral grays, **≤ 2 % red**. Red is a *stamp*, not a theme: one red element per view is enough. الأحمر ختمٌ لا سمة: يكفي عنصر أحمر واحد في كل شاشة.

**Contrast / التباين** (WCAG 2.2 AA, measured by the test-suite): ink on paper 10.8 : 1 · ink deep on paper 14.8 : 1 · serial ink on paper 5.3 : 1 · verified on paper 4.8 : 1 · gray on paper 5.6 : 1 · paper on ink 10.8 : 1 · paper on ink deep 14.8 : 1.

## 4. Type / الخط

**Cairo** for everything — Arabic and Latin share one design, so a bilingual form reads as one voice. Weights: **400** body · **600** labels · **700** titles and the wordmark. It is embedded in the application, so documents look identical on every computer.
خط **Cairo** لكل شيء: العربية واللاتينية بتصميم واحد فيُقرأ النموذج ثنائي اللغة بصوت واحد. الأوزان: 400 للنص، 600 للعناوين الفرعية، 700 للعناوين والاسم. الخط مضمَّن في النظام فتظهر المستندات متطابقة على كل جهاز.

- Digits are **Latin** and always run left-to-right (`MR-2026-0001`), even inside Arabic text. الأرقام لاتينية واتجاهها من اليسار دائمًا.
- Keep lines to about 75 characters or fewer. اجعل السطر في حدود 75 حرفًا.

## 5. Voice / النبرة

Short, plain, active. Buttons name the result: **Save**, **Export**, **Restore** — not *Submit*. Errors say what happened and what to do. Never apologise, never shout.
قصيرة وواضحة وبصيغة الفعل. الأزرار تسمّي النتيجة: «حفظ»، «تصدير»، «استعادة». الأخطاء تقول ماذا حدث وماذا تفعل. لا اعتذار ولا صراخ.

| Instead of | Write |
|---|---|
| Submit | Save · حفظ |
| An error occurred | The number PO-2026-0007 is already used. Next free number: PO-2026-0008. |
| Are you sure? | Delete “PO-2026-0007”? It stays in the trash for 30 days. |

## 6. Where it lives / أين تظهر

| Place | Asset |
|---|---|
| Browser tab, bookmarks | [`logo-mark.svg`](logo-mark.svg), embedded as the favicon at build time |
| Application header | The mark (the in-page symbol `#mark`, generated from `logo-mark.svg` at build time) next to the name |
| Printed forms | The company's **own** logo slot — the Sanad mark never appears on a company's documents |
| Phone home screen | [`png/apple-touch-180.png`](png/apple-touch-180.png) · [`png/icon-192.png`](png/icon-192.png) · [`png/icon-512.png`](png/icon-512.png) |
| GitHub repository | [`png/social-preview-1280x640.png`](png/social-preview-1280x640.png) (Settings → Social preview) |

## 7. Ownership / الملكية

The name “Sanad / سند”, the mark and the wordmarks are © 2026 Seyofi Intelligent Core. The [software licence](../LICENSE) covers the code; it does **not** give anyone the right to use the name or the logo on another product. Showing the logo in your own documentation to say that you *use* Sanad is fine.

الاسم «سند / Sanad» والشعار والعلامات النصية © 2026 Seyofi Intelligent Core. ترخيص البرنامج يغطي الشيفرة فقط، ولا يمنح أحدًا حق استخدام الاسم أو الشعار على منتج آخر.

## 8. Regenerating the assets / إعادة توليد الملفات

```powershell
npm run brand      # rewrites brand/*.svg, brand/png/*, brand/brand-board.html and brand-board.png from brand.json
```
