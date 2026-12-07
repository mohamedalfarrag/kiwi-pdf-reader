<div dir="rtl">

# ملف تسليم مشروع KIWI PDF Reader

حالة المشروع في 7 ديسمبر 2026: **مكتمل ومنشور ومؤرشف** إلى حين العمل على إضافات جديدة.

## الروابط

| ما هو | الرابط |
| --- | --- |
| الموقع (الصفحة التعريفية) | https://mohamedalfarrag.github.io/kiwi-pdf-reader/ |
| الكود المصدري | https://github.com/mohamedalfarrag/kiwi-pdf-reader |
| الإصدارات والمثبّتات | https://github.com/mohamedalfarrag/kiwi-pdf-reader/releases |
| المقارنة بين النسخ | [docs/VERSIONS.md](VERSIONS.md) |

## النسخ المنشورة

لكل نسخة اسم ثابت وإصدارات خاصة بها، وكل نسخة كاملة ومستقلة.

| النسخة | آخر إصدار | الفرع | الوسم (tag) | المثبّت |
| --- | --- | --- | --- | --- |
| KIWI المذاكرة (الرئيسية) | 1.0.1 | `main` | `study-v1.0.1` | `KIWI-Study-Setup-1.0.1.exe` |
| KIWI القارئ | 1.0.1 | `release/reader` | `reader-v1.0.1` | `KIWI-Reader-Setup-1.0.1.exe` |
| KIWI الخفيفة | 1.0.1 | `release/lite` | `lite-v1.0.1` | `KIWI-Lite-Setup-1.0.1.exe` |

- الإصدار 1.0 من كل نسخة ما زال متاحاً للتحميل، والإصدار 1.0.1 يضيف الشعار الجديد فقط.
- فرع `gh-pages` يحمل الموقع فقط، ويُنشر تلقائياً من مجلد `site/`.

## كيف تعمل الأشياء

- **إصدار جديد:** غيّر `version` في `package.json` على فرع النسخة، واكتب ملاحظات الإصدار في `docs/release-notes/<edition>-v<version>.md`، ثم ارفع وسماً مثل `study-v1.1.0`. يبني GitHub Actions المثبّت وينشر الإصدار وحده. التفاصيل في [docs/RELEASING.md](RELEASING.md).
- **الموقع:** عدّل الملفات في `site/` على `main` وارفعها، فيُحدَّث الموقع تلقائياً خلال دقيقة.
- **الشعار والأيقونات:** ضع الشعار النهائي في `brand/logo/kiwi-logo-horizontal.svg` ثم شغّل `npm run icons` لتوليد أيقونات التطبيق والمثبّت وملفات PDF.
- **ملفات الهوية الأصلية** (ملفات Illustrator ودليل الهوية PDF) محفوظة على جهازك فقط في مجلد المشروع وفي `brand/source/`. لا تُرفع إلى GitHub حتى تكتمل الهوية بشكل احترافي، وقد مُسحت من سجلّ الكود.

## مجلد المشروع على الجهاز

| المجلد أو الملف | محتواه |
| --- | --- |
| `src/` | كود التطبيق (Electron و pdf.js) |
| `site/` | الموقع |
| `brand/logo/` | الشعار النهائي (مرفوع) |
| `brand/source/`، وملفات `.ai` و`.pdf` في جذر المجلد، و`PNG/` و`SVG/` | ملفات المصمم (على الجهاز فقط) |
| `docs/` | التوثيق وملاحظات الإصدارات |

مجلدا `node_modules/` و`dist/` حُذفا لتوفير المساحة. لاستئناف العمل شغّل `npm ci` ثم `npm start`.

## أفكار للمرحلة القادمة

- توقيع المثبّت رقمياً حتى يختفي تحذير SmartScreen (الخطوات في [docs/RELEASING.md](RELEASING.md)).
- نسخ أندرويد للجوال والتابلت (القارئ والمذاكرة) وأندرويد TV (القارئ)، كما في قسم الأجهزة في [docs/VERSIONS.md](VERSIONS.md).
- إصدار «المذاكرة 1.1» بمزايا جديدة عند الحاجة.

</div>

---

## KIWI PDF Reader handover (English summary)

Status on 7 December 2026: complete, published and archived until new features are planned.

- Website: https://mohamedalfarrag.github.io/kiwi-pdf-reader/ (source in `site/`, published to `gh-pages` by `.github/workflows/pages.yml`).
- Editions: **Study** (main, branch `main`), **Reader** (`release/reader`), **Lite** (`release/lite`), each at 1.0.1. Tags are `<edition>-v<version>`; pushing one builds and publishes the release (`.github/workflows/release.yml`, see [RELEASING.md](RELEASING.md)).
- Logo: `brand/logo/kiwi-logo-horizontal.svg`; run `npm run icons` after changing it.
- Brand source files (Illustrator, brand guide PDF) stay on the owner's computer only, are git-ignored and were removed from the history. Do not commit them until the brand kit is final.
- To resume: `npm ci`, then `npm start`.
- Next ideas: code signing, Android and Android TV editions, Study 1.1.
