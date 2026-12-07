// All interface text in English and Arabic.
// To add a language: add a block below with the same keys, and set its
// direction in DIRECTIONS.

export const DIRECTIONS = { en: 'ltr', ar: 'rtl' };

export const STRINGS = {
  en: {
    open: 'Open',
    openPdf: 'Open a PDF file',
    openDialogTitle: 'Open a PDF file',
    tagline: 'A simple, fresh way to read your PDF files.',
    dropHint: 'or drag and drop a PDF file anywhere in this window',
    dropHere: 'Drop the PDF file to open it',
    loading: 'Opening…',
    prevPage: 'Previous page',
    nextPage: 'Next page',
    pageNumber: 'Page number',
    ofTotal: 'of {total}',
    zoom: 'Zoom',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    fitWidth: 'Fit width',
    fitPage: 'Fit page',
    switchLanguage: 'العربية — switch to Arabic',
    otherLanguage: 'عربي',
    more: 'More',
    fullscreen: 'Full screen',
    closeDocument: 'Close document',
    setDefault: 'Make KIWI the default PDF app…',
    shortcuts: 'Keyboard shortcuts',
    about: 'About KIWI',
    close: 'Close',
    ok: 'Open',
    cancel: 'Cancel',

    defaultTitle: 'Make KIWI your default PDF app?',
    defaultBody: 'If you like, KIWI can open your PDF files whenever you double-click them. This is completely optional, and KIWI will not change anything without your permission.',
    defaultNote: 'Windows asks you to confirm this yourself: we will open the Default Apps page in Windows Settings, where you can choose KIWI PDF Reader for .pdf files.',
    defaultYes: 'Yes, open Default Apps',
    defaultLater: 'Ask me later',
    defaultNo: 'No, thanks',
    defaultOpened: 'In Windows Settings, choose KIWI PDF Reader for .pdf files.',
    defaultFailed: 'Could not open Windows Settings. Open Settings > Apps > Default apps manually.',

    passwordTitle: 'Password required',
    passwordBody: 'This PDF is protected. Enter its password to open it.',
    passwordWrong: 'Incorrect password. Please try again.',

    errorOpen: 'Could not open this file. It may be damaged or not a PDF.',
    errorNotPdf: 'Only PDF files can be opened.',
    aboutBody: 'Free and open-source PDF reader, released under the MIT License.',
    developedBy: 'Developed by',
    developerName: 'Mohamed Farrag',
    developerRole: 'Lead developer',
    projectPage: 'Project page on GitHub',
    version: 'Version {version}',

    scGroupFile: 'File',
    scGroupNav: 'Navigation',
    scGroupView: 'View',
    scOpen: 'Open a file',
    scClose: 'Close the document',
    scNext: 'Next page',
    scPrev: 'Previous page',
    scFirstLast: 'First / last page',
    scGoTo: 'Go to page number',
    scGroupText: 'Text',
    scCopy: 'Copy selected text',
    scSelectAll: 'Select all text on the shown pages',
    linkTitle: 'Open this link?',
    linkBody: 'This link will open in your web browser:',
    linkOpen: 'Open link',
    linkInternal: 'Go to the linked page',
    linkBlocked: 'This type of link cannot be opened.',
    scScroll: 'Scroll',
    scZoomIn: 'Zoom in',
    scZoomOut: 'Zoom out',
    scZoomReset: 'Actual size (100%)',
    scFitWidth: 'Fit width',
    scFitPage: 'Fit page',
    scZoomWheel: 'Zoom with the mouse wheel',
    scFullscreen: 'Full screen',
    scLanguage: 'Switch language',
    scHelp: 'Show this list',
    mouseWheel: 'Wheel',
  },

  ar: {
    open: 'فتح',
    openPdf: 'افتح ملف PDF',
    openDialogTitle: 'فتح ملف PDF',
    tagline: 'طريقة بسيطة ومنعشة لقراءة ملفات PDF.',
    dropHint: 'أو اسحب ملف PDF وأفلته في أي مكان داخل هذه النافذة',
    dropHere: 'أفلت ملف PDF لفتحه',
    loading: 'جارٍ الفتح…',
    prevPage: 'الصفحة السابقة',
    nextPage: 'الصفحة التالية',
    pageNumber: 'رقم الصفحة',
    ofTotal: 'من {total}',
    zoom: 'التكبير',
    zoomIn: 'تكبير',
    zoomOut: 'تصغير',
    fitWidth: 'ملاءمة العرض',
    fitPage: 'ملاءمة الصفحة',
    switchLanguage: 'English — التبديل إلى الإنجليزية',
    otherLanguage: 'EN',
    more: 'المزيد',
    fullscreen: 'ملء الشاشة',
    closeDocument: 'إغلاق المستند',
    setDefault: 'جعل KIWI التطبيق الافتراضي لملفات PDF…',
    shortcuts: 'اختصارات لوحة المفاتيح',
    about: 'حول KIWI',
    close: 'إغلاق',
    ok: 'فتح',
    cancel: 'إلغاء',

    defaultTitle: 'هل تريد جعل KIWI التطبيق الافتراضي لملفات PDF؟',
    defaultBody: 'إذا رغبت، يمكن لـ KIWI فتح ملفات PDF تلقائياً عند النقر عليها نقراً مزدوجاً. هذا اختياري تماماً، ولن يغيّر KIWI أي شيء دون إذنك.',
    defaultNote: 'يطلب ويندوز منك تأكيد ذلك بنفسك: سنفتح لك صفحة "التطبيقات الافتراضية" في إعدادات ويندوز، ومنها تختار KIWI PDF Reader لملفات ‎.pdf.',
    defaultYes: 'نعم، افتح التطبيقات الافتراضية',
    defaultLater: 'ذكّرني لاحقاً',
    defaultNo: 'لا، شكراً',
    defaultOpened: 'في إعدادات ويندوز، اختر KIWI PDF Reader لملفات ‎.pdf.',
    defaultFailed: 'تعذّر فتح إعدادات ويندوز. افتح الإعدادات ثم التطبيقات ثم التطبيقات الافتراضية يدوياً.',

    passwordTitle: 'كلمة المرور مطلوبة',
    passwordBody: 'هذا الملف محمي. أدخل كلمة المرور لفتحه.',
    passwordWrong: 'كلمة المرور غير صحيحة. حاول مرة أخرى.',

    errorOpen: 'تعذّر فتح هذا الملف. قد يكون تالفاً أو ليس ملف PDF.',
    errorNotPdf: 'يمكن فتح ملفات PDF فقط.',
    aboutBody: 'قارئ PDF مجاني ومفتوح المصدر، صادر بموجب ترخيص MIT.',
    developedBy: 'تطوير',
    developerName: 'محمد فراج',
    developerRole: 'المطوّر الأساسي',
    projectPage: 'صفحة المشروع على GitHub',
    version: 'الإصدار {version}',

    scGroupFile: 'الملف',
    scGroupNav: 'التنقل',
    scGroupView: 'العرض',
    scOpen: 'فتح ملف',
    scClose: 'إغلاق المستند',
    scNext: 'الصفحة التالية',
    scPrev: 'الصفحة السابقة',
    scFirstLast: 'الصفحة الأولى / الأخيرة',
    scGoTo: 'الانتقال إلى رقم صفحة',
    scGroupText: 'النص',
    scCopy: 'نسخ النص المحدد',
    scSelectAll: 'تحديد كل النص في الصفحات المعروضة',
    linkTitle: 'هل تريد فتح هذا الرابط؟',
    linkBody: 'سيُفتح هذا الرابط في متصفح الإنترنت:',
    linkOpen: 'فتح الرابط',
    linkInternal: 'الانتقال إلى الصفحة المرتبطة',
    linkBlocked: 'لا يمكن فتح هذا النوع من الروابط.',
    scScroll: 'التمرير',
    scZoomIn: 'تكبير',
    scZoomOut: 'تصغير',
    scZoomReset: 'الحجم الفعلي (‎100%‎)',
    scFitWidth: 'ملاءمة العرض',
    scFitPage: 'ملاءمة الصفحة',
    scZoomWheel: 'التكبير بعجلة الفأرة',
    scFullscreen: 'ملء الشاشة',
    scLanguage: 'تبديل اللغة',
    scHelp: 'عرض هذه القائمة',
    mouseWheel: 'العجلة',
  },
};

let current = 'en';

export function setLanguage(lang) {
  current = STRINGS[lang] ? lang : 'en';
  const root = document.documentElement;
  root.lang = current;
  root.dir = DIRECTIONS[current];

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const shortcut = el.dataset.shortcut ? ` (${el.dataset.shortcut})` : '';
    el.title = t(el.dataset.i18nTitle) + shortcut;
    el.setAttribute('aria-label', t(el.dataset.i18nTitle));
  });
  return current;
}

export function getLanguage() {
  return current;
}

export function t(key, vars = {}) {
  let s = (STRINGS[current] && STRINGS[current][key]) || STRINGS.en[key] || key;
  for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
  return s;
}
