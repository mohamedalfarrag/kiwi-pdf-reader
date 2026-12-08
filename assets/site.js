// Language switch for the KIWI landing page. Arabic text is written in
// index.html; English comes from the table below.
(function () {
  const en = {
    title: 'KIWI PDF Reader: a free PDF reader in Arabic and English',
    navFeatures: 'Features',
    navEditions: 'Editions',
    navInstall: 'Install',
    navBrand: 'Brand',
    eyebrow: 'Free and open source · for Windows',
    heroTitle: 'Read and study PDFs in <mark class="hl">Arabic</mark> and English',
    heroLead: 'KIWI is a light, simple PDF reader that understands right-to-left Arabic. Highlight text and write notes, saved inside the PDF itself, so they show up in any other PDF app.',
    ctaDownload: 'Download KIWI Study 1.0.1',
    ctaEditions: 'Compare editions',
    factWin: 'Windows, 64-bit',
    factAds: 'ads or accounts',
    factOss: 'open source',
    noteHead: 'Note 2 · Page 1',
    noteBody: 'Key idea: summarise it in the study notebook.',
    mq1: 'Right-to-left Arabic',
    mq2: 'Highlights in four colours',
    mq3: 'Notes saved in the file',
    mq4: 'Book view',
    mq5: 'Works offline',
    mq6: 'Free forever',
    k1: '01 · Features',
    k2: '02 · Editions',
    k3: '03 · Install',
    featTitle: 'Everything you need to read and study',
    featSub: 'Made for people who read books and long documents every day, and for students reviewing their lessons.',
    f1t: 'Highlights and notes',
    f1d: 'Highlight in four colours, and add a note on text or anywhere on the page. Every note is numbered in a list in the sidebar.',
    f2t: 'Saved inside the file',
    f2d: 'KIWI saves highlights and notes as standard PDF annotations, so they also show up in Acrobat, Edge and Chrome.',
    f3t: 'Truly Arabic',
    f3d: 'A right-to-left Arabic interface and an English one, precise selection and copying of Arabic text, and two-page view for Arabic books from the right.',
    f4t: 'Comfortable reading',
    f4d: 'Two-page book view, full-screen reading mode, cream or night page colour, and light or dark themes.',
    f5t: 'Fast navigation',
    f5d: 'Tabs for several files, contents, page thumbnails and bookmarks, and every file reopens at the last page you read.',
    f6t: 'Free and private',
    f6d: 'Open source under the MIT license. Works offline, with no account and no ads, and never sends your files anywhere.',
    edTitle: 'Choose the edition that suits you',
    edSub: 'Each edition is complete and standalone, with its own versions. More seeds, more features: Study is the main edition; Reader and Lite are lighter.',
    eLite: 'Lite',
    eLiteFor: 'For opening and viewing PDFs as simply as possible.',
    eLite1: 'Viewing, zoom and page navigation',
    eLite2: 'Keyboard shortcuts',
    eAll: 'Arabic and English interface',
    eReader: 'Reader',
    eReaderFor: 'For reading books and long documents every day.',
    eReader1: 'Everything in Lite',
    eReader2: 'Copy text, clickable links, tabs',
    eReader3: 'Book view, reading mode, themes',
    eReader4: 'Contents, thumbnails, bookmarks',
    eStudy: 'Study',
    eStudyFor: 'For students and anyone who reviews documents.',
    eStudy1: 'Everything in Reader',
    eStudy2: 'Highlights in four colours',
    eStudy3: 'Sticky notes and notes on text',
    eStudy4: 'Saved inside the PDF',
    main: 'Main edition',
    get: 'Details and download',
    compare: 'Full comparison of the editions',
    inTitle: 'Install in a minute',
    in1t: 'Download the installer',
    in1d: 'Pick the edition that suits you and download its .exe file.',
    in2t: 'Run it',
    in2d: 'The installer is not code-signed yet. If Windows SmartScreen warns you, click More info, then Run anyway.',
    in3t: 'Open your files',
    in3d: 'On first launch KIWI asks whether to become your default PDF app. It never changes that without your consent.',
    ossTitle: 'Open source',
    ossText: 'The KIWI source code is open to everyone on GitHub. Read it, suggest improvements and report issues.',
    ossBtn: 'Source on GitHub',
    brandTitle: 'The KIWI visual identity',
    brandText: 'The logo, colours, fonts and elements, and how to use them in icons, PDF files and file names.',
    brandBtn: 'Open the brand guide',
    made: 'Developed by Mohamed Farrag',
    license: 'MIT license',
  };
  const shotAlt = {
    ar: 'KIWI المذاكرة: نص مظلّل وقائمة الملاحظات في الشريط الجانبي',
    en: 'KIWI Study: highlighted text and the notes list in the sidebar',
  };

  // Keep the Arabic text that is already in the page.
  const ar = { title: document.title };
  document.querySelectorAll('[data-t]').forEach((el) => {
    ar[el.dataset.t] = el.textContent;
  });
  document.querySelectorAll('[data-h]').forEach((el) => {
    ar[el.dataset.h] = el.innerHTML;
  });

  const button = document.getElementById('lang');
  const shot = document.getElementById('shot');

  function apply(lang) {
    const t = lang === 'en' ? en : ar;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';
    document.title = t.title;
    document.querySelectorAll('[data-t]').forEach((el) => {
      if (t[el.dataset.t]) el.textContent = t[el.dataset.t];
    });
    // Trusted strings from this file only: they may hold a <mark>.
    document.querySelectorAll('[data-h]').forEach((el) => {
      if (t[el.dataset.h]) el.innerHTML = t[el.dataset.h];
    });
    shot.src = `assets/img/study-${lang}.webp`;
    shot.alt = shotAlt[lang];
    button.textContent = lang === 'en' ? 'العربية' : 'English';
    document.querySelectorAll('a[href^="brand"]').forEach((a) => {
      a.href = lang === 'en' ? 'brand-en.html' : 'brand.html';
    });
    try { localStorage.setItem('kiwi-lang', lang); } catch (_) { /* private mode */ }
  }

  let lang = new URLSearchParams(location.search).get('lang');
  if (!lang) {
    try { lang = localStorage.getItem('kiwi-lang'); } catch (_) { /* private mode */ }
  }
  if (!lang) lang = (navigator.language || '').toLowerCase().startsWith('ar') ? 'ar' : 'en';
  if (lang !== 'ar') apply('en');

  button.addEventListener('click', () => apply(document.documentElement.lang === 'ar' ? 'en' : 'ar'));

  // Header border once the page scrolls.
  const top = document.querySelector('.top');
  const onScroll = () => top.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Reveal sections as they come into view.
  const items = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
    items.forEach((el) => io.observe(el));
  } else {
    items.forEach((el) => el.classList.add('in'));
  }
})();
