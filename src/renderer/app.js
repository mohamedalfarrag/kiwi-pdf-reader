import * as pdfjsLib from '../../node_modules/pdfjs-dist/build/pdf.min.mjs';
import { setLanguage, getLanguage, t } from './i18n.js';
import * as study from './study.js';

const PDFJS_BASE = new URL('../../node_modules/pdfjs-dist/', import.meta.url).href;
pdfjsLib.GlobalWorkerOptions.workerSrc = `${PDFJS_BASE}build/pdf.worker.min.mjs`;

// 100% zoom shows the page at its real printed size (PDF points -> CSS px).
const CSS_UNITS = 96 / 72;
const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 6;
const PAGE_GAP = 16;
const SPREAD_GAP = 4; // between the two pages of a spread (features.css)
const PAGES_PADDING_X = 40; // left + right padding of .pages
const MAX_RENDERED_PAGES = 12; // free memory of pages far from view
const MAX_CANVAS_PIXELS = 16_777_216;

const $ = (id) => document.getElementById(id);
const el = {
  container: $('viewer-container'),
  pages: document.createElement('div'), // the active tab's pages
  tabbar: $('tabbar'),
  tabList: $('tab-list'),
  welcome: $('welcome'),
  loading: $('loading'),
  pageInput: $('page-input'),
  pageTotal: $('page-total'),
  prev: $('btn-prev'),
  next: $('btn-next'),
  zoomIn: $('btn-zoom-in'),
  zoomOut: $('btn-zoom-out'),
  zoomSelect: $('zoom-select'),
  zoomCustom: $('zoom-custom'),
  open: $('btn-open'),
  openWelcome: $('btn-open-welcome'),
  lang: $('btn-lang'),
  menuBtn: $('btn-menu'),
  menu: $('menu'),
  dropOverlay: $('drop-overlay'),
  toast: $('toast'),
  toolbar: document.querySelector('.toolbar'),
  sidebar: $('sidebar'),
  sidebarBtn: $('btn-sidebar'),
  sidebarPanel: $('sidebar-panel'),
  bookmarkBtn: $('btn-bookmark'),
  viewBtn: $('btn-view'),
  viewMenu: $('view-menu'),
  readingHint: $('reading-hint'),
};
const THUMB_WIDTH = 150;
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

const state = {
  doc: null,
  loadingTask: null,
  fileName: '',
  views: [], // { el, width, height, canvas, renderedScale, task, page }
  zoomMode: 'width', // 'width' | 'page' | number
  scale: 1,
  current: 1,
  rendered: new Set(),
  version: '',
  edition: '',
  filePath: '',
  viewMode: 'continuous', // continuous | single | spread
  rtlBook: false, // spread pages read right to left (Arabic books)
  bookmarks: new Set(),
  outline: null, // promise of the document outline
  annots: study.newAnnotState(), // highlights and notes (study.js)
  reading: false,
  recent: [],
  tabs: [], // open documents; the active one's fields are copied onto state
  activeId: null,
  prefs: { theme: 'kiwi-light', pageTone: 'normal', viewMode: 'continuous', sidebar: false, sidebarTab: 'outline' },
};

// ---------------------------------------------------------------- Opening

async function chooseAndOpen() {
  const filePath = await window.kiwi.openPdfDialog(t('openDialogTitle'));
  if (filePath) openPath(filePath);
}

async function openPath(filePath) {
  if (!/\.pdf$/i.test(filePath)) {
    showToast(t('errorNotPdf'));
    return;
  }
  // A file that is already open just gets its tab back.
  const key = filePath.toLowerCase();
  const existing = state.tabs.find((tab) => tab !== activeTab() && tab.filePath.toLowerCase() === key);
  if (existing) return switchTab(existing);
  if (activeTab()?.filePath.toLowerCase() === key) return;
  setLoading(true);
  try {
    const file = await window.kiwi.readFile(filePath);
    await openData(file.data, file.name, file.path);
  } catch (err) {
    console.error(err);
    setLoading(false);
    if (err && err.name === 'KiwiCancelled') return;
    showToast(t('errorOpen'));
  }
}

// Fields that belong to one open document (one tab). The active tab's
// values live directly on `state` so the viewer code can use them.
const TAB_FIELDS = ['doc', 'loadingTask', 'fileName', 'filePath', 'views', 'zoomMode', 'scale', 'current', 'rendered', 'viewMode', 'rtlBook', 'bookmarks', 'outline', 'annots'];
let nextTabId = 1;

function activeTab() {
  return state.tabs.find((tab) => tab.id === state.activeId) || null;
}

function storeActiveTab() {
  const tab = activeTab();
  if (!tab) return;
  for (const f of TAB_FIELDS) tab[f] = state[f];
  tab.scrollTop = el.container.scrollTop;
  tab.scrollLeft = el.container.scrollLeft;
}

function loadTab(tab) {
  for (const f of TAB_FIELDS) state[f] = tab[f];
  state.activeId = tab ? tab.id : null;
}

function emptyTabState() {
  return {
    doc: null, loadingTask: null, fileName: '', filePath: '', views: [], zoomMode: 'width', scale: 1, current: 1,
    rendered: new Set(), viewMode: state.prefs.viewMode, rtlBook: false, bookmarks: new Set(), outline: null,
    annots: study.newAnnotState(),
  };
}

// Stop drawing the current tab and hide it (its pages stay in memory).
function deactivateTab() {
  const tab = activeTab();
  if (!tab) return;
  saveFileState(true);
  storeActiveTab();
  for (const v of state.views) {
    if (v.task) {
      cancelRender(v);
      if (!v.canvas) v.renderedScale = 0;
    }
  }
  tab.pagesEl.hidden = true;
}

function showTab(tab) {
  loadTab(tab);
  el.pages = tab.pagesEl;
  el.pages.hidden = false;
  el.welcome.hidden = true;
  // The window or sidebar may have changed size while the tab was hidden.
  applyZoom({ keepPosition: false });
  el.container.scrollTop = tab.scrollTop || 0;
  el.container.scrollLeft = tab.scrollLeft || 0;
  markCurrent();
  updateTitle();
  updateControls();
  renderSidebar();
  renderTabs();
  scheduleRender();
}

function switchTab(tab) {
  if (!tab || tab.id === state.activeId) return;
  deactivateTab();
  showTab(tab);
  el.container.focus();
}

function cycleTab(dir) {
  if (state.tabs.length < 2) return;
  const i = state.tabs.findIndex((tab) => tab.id === state.activeId);
  switchTab(state.tabs[(i + dir + state.tabs.length) % state.tabs.length]);
}

async function openData(data, name, filePath = '') {
  setLoading(true);

  const task = pdfjsLib.getDocument({
    data,
    cMapUrl: `${PDFJS_BASE}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${PDFJS_BASE}standard_fonts/`,
    wasmUrl: `${PDFJS_BASE}wasm/`,
    iccUrl: `${PDFJS_BASE}iccs/`,
    isEvalSupported: false,
    enableXfa: false,
  });
  task.onPassword = (updatePassword, reason) => {
    askPassword(reason === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD).then((pw) => {
      if (pw === null) {
        task.destroy();
      } else {
        updatePassword(pw);
      }
    });
  };

  let doc;
  try {
    doc = await task.promise;
  } catch (err) {
    if (task.destroyed) {
      const cancelled = new Error('cancelled');
      cancelled.name = 'KiwiCancelled';
      throw cancelled;
    }
    throw err;
  }

  // Read every page size first so the scroll height is right from the start.
  const views = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const pageEl = document.createElement('div');
    pageEl.className = 'page is-loading';
    pageEl.dataset.page = String(i);
    views.push({ el: pageEl, width: vp.width, height: vp.height, canvas: null, renderedScale: 0, task: null, page });
  }
  const saved = filePath ? await window.kiwi.getFileState(filePath).catch(() => null) : null;

  // Open the document in a new tab next to the others.
  deactivateTab();
  const pagesEl = document.createElement('div');
  pagesEl.className = 'pages';
  el.container.insertBefore(pagesEl, el.loading);
  const tab = { id: nextTabId++, pagesEl, scrollTop: 0, scrollLeft: 0, ...emptyTabState() };
  state.tabs.push(tab);
  loadTab(tab);
  el.pages = pagesEl;

  state.doc = doc;
  state.loadingTask = task;
  state.fileName = name;
  state.filePath = filePath;
  state.views = views;

  // Pick up where the reader left off in this file.
  state.viewMode = saved?.viewMode || state.prefs.viewMode;
  state.rtlBook = typeof saved?.rtlBook === 'boolean' ? saved.rtlBook : getLanguage() === 'ar';
  state.bookmarks = new Set((saved?.bookmarks || []).filter((n) => n <= doc.numPages));
  layoutPages();

  el.welcome.hidden = true;
  setLoading(false);

  const zoom = saved?.zoom;
  state.zoomMode = typeof zoom === 'number' ? clampZoom(zoom) : zoom === 'page' ? 'page' : 'width';
  state.current = 1;
  applyZoom({ keepPosition: false });
  el.container.scrollTop = 0;
  const startPage = Number.isInteger(saved?.page) && saved.page > 1 && saved.page <= doc.numPages ? saved.page : 1;
  goToPage(startPage);
  if (startPage > 1) showToast(t('resumed', { page: startPage }), 3500);
  el.container.focus();
  updateTitle();
  updateControls();
  renderSidebar();
  renderTabs();
  saveFileState(true);
}

// Close one tab (the active one by default) and show its neighbour.
async function closeDocument(tab = activeTab(), { force = false } = {}) {
  if (!tab) return;
  if (tab.id === state.activeId) storeActiveTab();
  if (!force && tab.annots.dirty) {
    if (tab.id !== state.activeId) switchTab(tab);
    const answer = await askUnsaved(t('unsavedBody', { name: tab.fileName }), 'saveYes', 'dontSave');
    if (answer === 'cancel') return;
    if (answer === 'save' && !(await saveDocument(tab))) return;
  }
  study.closePopover();
  study.setNoteMode(false);
  if (tab.id !== state.activeId) {
    const index = state.tabs.indexOf(tab);
    state.tabs.splice(index, 1);
    await destroyTab(tab);
    renderTabs();
    return;
  }
  saveFileState(true);
  storeActiveTab();
  const index = state.tabs.indexOf(tab);
  state.tabs.splice(index, 1);
  const next = state.tabs[index] || state.tabs[index - 1] || null;
  if (next) {
    showTab(next);
  } else {
    if (state.reading) setReading(false);
    loadTab(null);
    Object.assign(state, emptyTabState());
    el.pages = document.createElement('div');
    el.welcome.hidden = false;
    updateTitle();
    updateControls();
    renderSidebar();
    renderTabs();
    window.kiwi.listRecent().then(renderRecent, () => {});
  }
  await destroyTab(tab);
}

async function destroyTab(tab) {
  for (const v of tab.views) cancelRender(v);
  tab.pagesEl.remove();
  tab.views = [];
  tab.rendered.clear();
  if (tab.loadingTask) await tab.loadingTask.destroy().catch(() => {});
  tab.doc = null;
}

function renderTabs() {
  storeActiveTab(); // so the active tab's name and path are current
  const unsaved = state.tabs.filter((tab) => tab.annots.dirty).length;
  const bar = el.tabbar;
  bar.hidden = !state.tabs.length;
  const list = el.tabList;
  list.replaceChildren(
    ...state.tabs.map((tab) => {
      const item = document.createElement('div');
      item.className = 'tab';
      item.setAttribute('role', 'tab');
      item.setAttribute('aria-selected', String(tab.id === state.activeId));
      item.title = tab.filePath || tab.fileName;
      const label = document.createElement('button');
      label.className = 'tab-label';
      label.textContent = tab.annots.dirty ? `• ${tab.fileName}` : tab.fileName;
      label.addEventListener('click', () => switchTab(tab));
      const close = document.createElement('button');
      close.className = 'tab-close';
      close.textContent = '×';
      close.title = t('closeTab');
      close.setAttribute('aria-label', `${t('closeTab')}: ${tab.fileName}`);
      close.addEventListener('click', () => closeDocument(tab));
      // Middle click closes a tab, as in a web browser.
      item.addEventListener('auxclick', (e) => {
        if (e.button === 1) closeDocument(tab);
      });
      item.append(label, close);
      return item;
    }),
  );
  list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  window.kiwi.setTabCount(state.tabs.length, unsaved);
}

// The window is closing with several tabs open: ask first.
async function confirmCloseAll() {
  storeActiveTab();
  const dirty = state.tabs.filter((tab) => tab.annots.dirty);
  if (dirty.length) {
    const answer = await askUnsaved(t('unsavedAllBody', { count: dirty.length }), 'saveAllExit', 'exitNoSave');
    if (answer === 'cancel') return;
    if (answer === 'save') {
      for (const tab of dirty) {
        if (tab.id !== state.activeId) switchTab(tab);
        if (!(await saveDocument(tab))) return;
      }
    }
    rememberAllTabs();
    window.kiwi.closeWindow();
    return;
  }
  const d = openDialog('dialog-close-all');
  $('close-all-message').textContent = t('closeAllBody', { count: state.tabs.length });
  d.returnValue = '';
  $('close-all-yes').focus();
  d.addEventListener(
    'close',
    () => {
      if (d.returnValue !== 'close') return;
      rememberAllTabs();
      window.kiwi.closeWindow();
    },
    { once: true },
  );
}

// Keep the reading position of every open tab.
function rememberAllTabs() {
  saveFileState(true);
  for (const tab of state.tabs) {
    if (tab.id !== state.activeId && tab.filePath) {
      window.kiwi.updateFileState(tab.filePath, {
        page: tab.current, pages: tab.views.length, zoom: tab.zoomMode, viewMode: tab.viewMode,
        rtlBook: tab.rtlBook, bookmarks: [...tab.bookmarks],
      });
    }
  }
}

// Unsaved highlights or notes: Save / Don't save / Cancel.
function askUnsaved(message, yesKey, noKey) {
  const d = openDialog('dialog-unsaved');
  $('unsaved-message').textContent = message;
  $('unsaved-save').textContent = t(yesKey);
  $('unsaved-discard').textContent = t(noKey);
  d.returnValue = '';
  $('unsaved-save').focus();
  return new Promise((resolve) => {
    d.addEventListener('close', () => resolve(d.returnValue || 'cancel'), { once: true });
  });
}

// ---------------------------------------------------------------- Saving (Study)

// Write the tab's highlights and notes into its PDF. Returns true when saved.
async function saveDocument(tab = activeTab(), { saveAs = false } = {}) {
  if (!tab || !tab.doc) return false;
  if (tab.id === state.activeId) storeActiveTab();
  study.closePopover();
  if (!tab.filePath) {
    showToast(t('saveFailed'));
    return false;
  }
  let outPath = tab.filePath;
  if (saveAs) {
    outPath = await window.kiwi.savePdfDialog(t('saveDialogTitle'), tab.filePath);
    if (!outPath) return false;
  }
  const result = await window.kiwi.saveAnnotations(tab.filePath, outPath, study.saveData(tab.annots));
  if (!result || !result.ok) {
    const key = result?.error === 'encrypted' ? 'saveEncrypted' : result?.error === 'busy' ? 'saveBusy' : 'saveFailed';
    showToast(t(key), 7000);
    return false;
  }
  study.markSaved(tab.annots);
  if (outPath.toLowerCase() !== tab.filePath.toLowerCase()) {
    // After Save As, the tab works on the new file.
    tab.filePath = outPath;
    tab.fileName = outPath.split(/[\/]/).pop();
    if (tab.id === state.activeId) {
      state.filePath = tab.filePath;
      state.fileName = tab.fileName;
      saveFileState(true);
    }
  }
  showToast(t('saved', { name: tab.fileName }), 2500);
  annotsChanged();
  return true;
}

function annotsChanged() {
  renderTabs();
  updateTitle();
  updateControls();
  if (!el.sidebar.hidden && state.prefs.sidebarTab === 'notes') renderSidebar();
}

// ---------------------------------------------------------------- Layout & zoom

function fitScale(mode) {
  if (!state.views.length) return 1;
  const availW = el.container.clientWidth - PAGES_PADDING_X - 2;
  const ref = state.views[state.current - 1] || state.views[0];
  // In two-page view a row holds two pages side by side.
  const across = state.viewMode === 'spread' && state.views.length > 1 ? 2 : 1;
  const usableW = availW - SPREAD_GAP * (across - 1);
  const maxW = Math.max(...state.views.map((v) => v.width)) * across;
  const widthScale = usableW / (maxW * CSS_UNITS);
  if (mode === 'width') return clampZoom(widthScale);
  const availH = el.container.clientHeight - PAGE_GAP * 2;
  const pageScale = Math.min(usableW / (ref.width * across * CSS_UNITS), availH / (ref.height * CSS_UNITS));
  return clampZoom(pageScale);
}

function clampZoom(z) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

function setZoom(mode) {
  state.zoomMode = typeof mode === 'number' ? clampZoom(mode) : mode;
  applyZoom({ keepPosition: true });
  saveFileState();
}

function applyZoom({ keepPosition }) {
  if (!state.views.length) {
    updateZoomControls();
    return;
  }
  // Remember where we are inside the current page.
  const cur = state.views[state.current - 1];
  const relative = keepPosition && cur
    ? (el.container.scrollTop - cur.el.offsetTop) / Math.max(1, cur.el.offsetHeight)
    : 0;
  const relativeX = el.container.scrollWidth > el.container.clientWidth
    ? (el.container.scrollLeft + el.container.clientWidth / 2) / el.container.scrollWidth
    : 0.5;

  state.scale = typeof state.zoomMode === 'number' ? state.zoomMode : fitScale(state.zoomMode);
  for (const v of state.views) {
    v.el.style.width = `${Math.floor(v.width * state.scale * CSS_UNITS)}px`;
    v.el.style.height = `${Math.floor(v.height * state.scale * CSS_UNITS)}px`;
    // Used by the PDF.js text layer to size and place the selectable text.
    v.el.style.setProperty('--total-scale-factor', String(state.scale * CSS_UNITS));
  }

  if (keepPosition && cur) {
    el.container.scrollTop = cur.el.offsetTop + relative * cur.el.offsetHeight;
    el.container.scrollLeft = relativeX * el.container.scrollWidth - el.container.clientWidth / 2;
  }
  updateZoomControls();
  scheduleRender();
}

function stepZoom(direction) {
  const s = state.scale;
  let next;
  if (direction > 0) next = ZOOM_STEPS.find((z) => z > s + 0.001) ?? MAX_ZOOM;
  else next = [...ZOOM_STEPS].reverse().find((z) => z < s - 0.001) ?? MIN_ZOOM;
  setZoom(next);
}

// ---------------------------------------------------------------- Rendering

let renderQueued = false;
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    updateCurrentPage();
    renderVisible();
  });
}

function visibleRange() {
  if (state.viewMode === 'single') return [state.current - 1, state.current - 1];
  const top = el.container.scrollTop;
  const bottom = top + el.container.clientHeight;
  const views = state.views;
  // Binary search for the first page whose bottom is below the viewport top.
  let lo = 0;
  let hi = views.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const v = views[mid].el;
    if (v.offsetTop + v.offsetHeight < top) lo = mid + 1;
    else hi = mid;
  }
  let last = lo;
  while (last + 1 < views.length && views[last + 1].el.offsetTop < bottom) last++;
  return [lo, last];
}

function renderVisible() {
  if (!state.views.length) return;
  const [first, last] = visibleRange();
  const wanted = [];
  for (let i = first; i <= last; i++) wanted.push(i);
  // Pre-render one page before and after for smooth scrolling. (Hidden
  // pages in single-page view are skipped: their text layer needs layout.)
  if (state.viewMode !== 'single') {
    if (last + 1 < state.views.length) wanted.push(last + 1);
    if (first - 1 >= 0) wanted.push(first - 1);
  }
  for (const i of wanted) renderPage(state.views[i]);
  freeFarPages(first, last);
}

function renderPage(view) {
  if (view.renderedScale === state.scale && (view.canvas || view.task)) return;
  // Take over the page's highlights and notes before its first drawing.
  if (!view.studyReady) {
    if (!view.preparing) {
      const doc = state.doc;
      view.preparing = study.preparePage(view, doc, state.annots).finally(() => {
        view.preparing = null;
        if (state.doc === doc) scheduleRender();
      });
    }
    return;
  }
  cancelRender(view);

  const scale = state.scale;
  const viewport = view.page.getViewport({ scale: scale * CSS_UNITS });
  let outputScale = window.devicePixelRatio || 1;
  const pixels = viewport.width * viewport.height * outputScale * outputScale;
  if (pixels > MAX_CANVAS_PIXELS) outputScale = Math.sqrt(MAX_CANVAS_PIXELS / (viewport.width * viewport.height));

  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width * outputScale);
  canvas.height = Math.floor(viewport.height * outputScale);
  canvas.setAttribute('aria-label', `${t('pageNumber')} ${view.el.dataset.page}`);

  const task = view.page.render({
    canvas,
    viewport,
    transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : null,
    annotationMode: pdfjsLib.AnnotationMode.ENABLE_STORAGE,
  });
  view.task = task;
  view.renderedScale = scale;

  task.promise.then(
    () => {
      if (view.task !== task) return;
      view.task = null;
      if (view.canvas) view.canvas.remove();
      view.canvas = canvas;
      view.el.prepend(canvas);
      view.el.classList.remove('is-loading');
      state.rendered.add(view);
      renderTextLayer(view, viewport);
      study.renderPageAnnots(view);
      renderLinkLayer(view);
    },
    (err) => {
      if (view.task === task) {
        view.task = null;
        view.renderedScale = 0;
      }
      if (err && err.name !== 'RenderingCancelledException') console.error(err);
    },
  );
}

function cancelRender(view) {
  if (view.task) {
    view.task.cancel();
    view.task = null;
  }
}

// ---------------------------------------------------------------- Text layer (select & copy)

function renderTextLayer(view, viewport) {
  removeTextLayer(view);
  const div = document.createElement('div');
  div.className = 'textLayer';
  // Keep the text under the links layer, above the canvas.
  view.canvas.after(div);
  const layer = new pdfjsLib.TextLayer({
    textContentSource: view.page.streamTextContent({ includeMarkedContent: true }),
    container: div,
    viewport,
  });
  view.textLayer = layer;
  view.textDiv = div;
  layer.render().then(
    () => {
      // Lets a drag that ends past the last line still select to the end.
      addWordGaps(div);
      const end = document.createElement('div');
      end.className = 'endOfContent';
      div.append(end);
    },
    (err) => {
      if (err && err.name !== 'AbortException') console.error(err);
    },
  );
}

// Some PDFs (often Arabic ones exported from Word) store each word as a
// separate positioned piece with no space character between them, so copied
// text runs words together. Insert an invisible space wherever two pieces on
// the same line are visibly apart.
function addWordGaps(layer) {
  const spans = [...layer.querySelectorAll('span:not(.markedContent)')].filter((s) => s.textContent);
  let prev = null;
  let prevRect = null;
  for (const span of spans) {
    const rect = span.getBoundingClientRect();
    if (prev && rect.height > 0 && prevRect.height > 0) {
      const lineHeight = Math.min(rect.height, prevRect.height);
      const sameLine = Math.abs(rect.top - prevRect.top) < lineHeight * 0.5;
      const gap = Math.max(rect.left - prevRect.right, prevRect.left - rect.right);
      const hasSpace = /\s$/.test(prev.textContent) || /^\s/.test(span.textContent);
      if (sameLine && !hasSpace && gap > lineHeight * 0.15) {
        const space = document.createElement('span');
        space.className = 'kiwi-gap';
        space.textContent = ' ';
        prev.after(space);
      }
    }
    prev = span;
    prevRect = rect;
  }
}

function removeTextLayer(view) {
  if (view.textLayer) {
    view.textLayer.cancel();
    view.textLayer = null;
  }
  if (view.textDiv) {
    view.textDiv.remove();
    view.textDiv = null;
  }
}

// While dragging a selection, stretch .endOfContent so the selection
// doesn't jump (same approach as the PDF.js viewer).
function bindTextSelection() {
  let selecting = null;
  el.container.addEventListener('mousedown', (e) => {
    const layer = e.target.closest?.('.textLayer');
    if (layer) {
      selecting = layer;
      layer.classList.add('selecting');
    }
  });
  document.addEventListener('mouseup', () => {
    if (selecting) selecting.classList.remove('selecting');
    selecting = null;
  });
}

// Copy the selected PDF text with Unicode normalized (e.g. Arabic
// presentation forms and ligatures become ordinary letters).
function bindCopy() {
  document.addEventListener('copy', (e) => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !el.pages.contains(sel.anchorNode)) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', pdfjsLib.normalizeUnicode(sel.toString()));
  });
}

function selectAllText() {
  const layers = el.pages.querySelectorAll('.textLayer');
  if (!layers.length) return;
  const range = document.createRange();
  range.setStartBefore(layers[0]);
  range.setEndAfter(layers[layers.length - 1]);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

// ---------------------------------------------------------------- Links

function renderLinkLayer(view) {
  if (view.linksRequested) return;
  view.linksRequested = true;
  const doc = state.doc;
  study.pageAnnotations(view).then(
    (annotations) => {
      if (!state.tabs.some((tab) => tab.doc === doc)) return;
      const links = annotations.filter((a) => a.subtype === 'Link' && (a.url || a.dest || a.action));
      if (!links.length) return;
      const vp = view.page.getViewport({ scale: 1 });
      const layer = document.createElement('div');
      layer.className = 'linkLayer';
      for (const link of links) {
        const [x1, y1] = vp.convertToViewportPoint(link.rect[0], link.rect[1]);
        const [x2, y2] = vp.convertToViewportPoint(link.rect[2], link.rect[3]);
        const a = document.createElement('a');
        a.style.left = `${(Math.min(x1, x2) / vp.width) * 100}%`;
        a.style.top = `${(Math.min(y1, y2) / vp.height) * 100}%`;
        a.style.width = `${(Math.abs(x2 - x1) / vp.width) * 100}%`;
        a.style.height = `${(Math.abs(y2 - y1) / vp.height) * 100}%`;
        a.href = '#';
        if (link.url) {
          a.title = link.url;
          a.dataset.url = link.url;
        } else {
          a.title = t('linkInternal');
        }
        a.addEventListener('click', (e) => {
          e.preventDefault();
          followLink(link);
        });
        layer.append(a);
      }
      view.el.append(layer);
    },
    (err) => console.error(err),
  );
}

async function followLink(link) {
  if (link.url) {
    openExternalLink(link.url);
    return;
  }
  if (link.action) {
    const actions = {
      NextPage: () => goToPage(state.current + 1),
      PrevPage: () => goToPage(state.current - 1),
      FirstPage: () => goToPage(1),
      LastPage: () => goToPage(state.views.length),
    };
    actions[link.action]?.();
    return;
  }
  const page = await resolveDestination(link.dest);
  if (page) goToPage(page);
}

async function resolveDestination(dest) {
  const doc = state.doc;
  if (!doc || !dest) return null;
  try {
    const explicit = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
    if (!Array.isArray(explicit) || !explicit.length) return null;
    const ref = explicit[0];
    const index = typeof ref === 'object' && ref !== null ? await doc.getPageIndex(ref) : Number(ref);
    return Number.isInteger(index) ? index + 1 : null;
  } catch (err) {
    console.error(err);
    return null;
  }
}

function openExternalLink(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    showToast(t('linkBlocked'));
    return;
  }
  if (!['http:', 'https:', 'mailto:'].includes(parsed.protocol)) {
    showToast(t('linkBlocked'));
    return;
  }
  const d = openDialog('dialog-link');
  $('link-url').textContent = parsed.href;
  d.returnValue = '';
  $('link-open').focus();
  d.addEventListener(
    'close',
    () => {
      if (d.returnValue === 'open') window.kiwi.openExternal(parsed.href);
    },
    { once: true },
  );
}

function freeFarPages(first, last) {
  if (state.rendered.size <= MAX_RENDERED_PAGES) return;
  const center = (first + last) / 2;
  const sorted = [...state.rendered].sort(
    (a, b) => Math.abs(state.views.indexOf(b) - center) - Math.abs(state.views.indexOf(a) - center),
  );
  while (state.rendered.size > MAX_RENDERED_PAGES && sorted.length) {
    const v = sorted.shift();
    const idx = state.views.indexOf(v);
    if (idx >= first - 1 && idx <= last + 1) continue;
    cancelRender(v);
    if (v.canvas) {
      v.canvas.width = 0;
      v.canvas.height = 0;
      v.canvas.remove();
      v.canvas = null;
    }
    v.renderedScale = 0;
    removeTextLayer(v);
    v.hlLayer?.remove();
    v.noteLayer?.remove();
    v.hlLayer = v.noteLayer = null;
    v.el.classList.add('is-loading');
    state.rendered.delete(v);
  }
}

// ---------------------------------------------------------------- Navigation

function updateCurrentPage() {
  if (!state.views.length || state.viewMode === 'single') return;
  const line = el.container.scrollTop + el.container.clientHeight * 0.35;
  let page = 1;
  for (let i = 0; i < state.views.length; i++) {
    if (state.views[i].el.offsetTop <= line) page = i + 1;
    else break;
  }
  // At the very bottom, the last page is the current one.
  if (el.container.scrollTop + el.container.clientHeight >= el.container.scrollHeight - 2) {
    page = state.views.length;
  }
  page = rowStart(page);
  if (page !== state.current) {
    state.current = page;
    onPageChanged();
  }
}

// First page of the row that holds page p. In two-page view the cover
// stands alone, then pages pair up: 2-3, 4-5, ...
function rowStart(p) {
  if (state.viewMode !== 'spread' || p <= 1) return p;
  return p % 2 === 0 ? p : p - 1;
}

function stepPage(dir) {
  if (state.viewMode !== 'spread') return goToPage(state.current + dir);
  const rs = rowStart(state.current);
  if (dir > 0) return goToPage(rs === 1 ? 2 : rs + 2);
  return goToPage(rs <= 2 ? 1 : rs - 2);
}

function goToPage(n, { atEnd = false } = {}) {
  if (!state.views.length) return;
  const page = rowStart(Math.min(state.views.length, Math.max(1, Math.round(n))));
  state.current = page;
  if (state.viewMode === 'single') {
    markCurrent();
    el.container.scrollTop = atEnd ? el.container.scrollHeight : 0;
  } else {
    el.container.scrollTop = state.views[page - 1].el.offsetTop - PAGE_GAP;
  }
  onPageChanged();
  scheduleRender();
}

function onPageChanged() {
  markCurrent();
  updateControls();
  saveFileState();
}

function markCurrent() {
  state.views.forEach((v, i) => v.el.classList.toggle('is-current', i === state.current - 1));
  if (!el.sidebar.hidden && state.prefs.sidebarTab === 'thumbs') {
    el.sidebarPanel.querySelectorAll('.thumb').forEach((b) => {
      const on = Number(b.dataset.page) === state.current;
      b.classList.toggle('is-current', on);
      if (on) b.scrollIntoView({ block: 'nearest' });
    });
  }
}

// Arrange the pages for the chosen view: one column, one page at a time,
// or two pages side by side.
function layoutPages() {
  const mode = state.viewMode;
  el.pages.classList.toggle('mode-single', mode === 'single');
  el.pages.classList.toggle('mode-spread', mode === 'spread');
  if (mode !== 'spread') {
    el.pages.replaceChildren(...state.views.map((v) => v.el));
  } else {
    const rows = [];
    for (let i = 0; i < state.views.length; ) {
      const row = document.createElement('div');
      row.className = state.rtlBook ? 'spread rtl' : 'spread';
      const count = i === 0 ? 1 : 2;
      for (let k = 0; k < count && i < state.views.length; k++, i++) row.append(state.views[i].el);
      rows.push(row);
    }
    el.pages.replaceChildren(...rows);
  }
  state.views.forEach((v, i) => v.el.classList.toggle('is-bookmarked', state.bookmarks.has(i + 1)));
  markCurrent();
}

function setViewMode(mode) {
  setPref('viewMode', mode);
  state.viewMode = mode;
  if (state.views.length) {
    const page = state.current;
    layoutPages();
    applyZoom({ keepPosition: false });
    goToPage(page);
  }
  updateControls();
}

function setRtlBook(on) {
  state.rtlBook = on;
  el.pages.querySelectorAll('.spread').forEach((r) => r.classList.toggle('rtl', on));
  saveFileState();
  updateControls();
}

// ---------------------------------------------------------------- Reading state

let saveTimer = null;
function saveFileState(now = false) {
  if (!state.filePath || !state.views.length) return;
  clearTimeout(saveTimer);
  const filePath = state.filePath;
  const patch = {
    page: state.current,
    pages: state.views.length,
    zoom: state.zoomMode,
    viewMode: state.viewMode,
    rtlBook: state.rtlBook,
    bookmarks: [...state.bookmarks],
  };
  const run = () => window.kiwi.updateFileState(filePath, patch).catch(() => {});
  if (now) run();
  else saveTimer = setTimeout(run, 500);
}

function toggleBookmark() {
  if (!state.views.length) return;
  const page = state.current;
  if (state.bookmarks.has(page)) {
    state.bookmarks.delete(page);
    showToast(t('bookmarkRemoved', { page }), 2500);
  } else {
    state.bookmarks.add(page);
    showToast(t('bookmarkAdded', { page }), 2500);
  }
  state.views[page - 1].el.classList.toggle('is-bookmarked', state.bookmarks.has(page));
  saveFileState();
  updateControls();
  if (state.prefs.sidebarTab === 'bookmarks') renderSidebar();
}

function renderRecent(list) {
  state.recent = Array.isArray(list) ? list : [];
  const ul = $('recent-list');
  ul.replaceChildren(
    ...state.recent.map((item) => {
      const li = document.createElement('li');
      const open = document.createElement('button');
      open.className = 'recent-open';
      open.title = item.path;
      const icon = document.createElement('img');
      icon.className = 'recent-icon';
      icon.src = 'assets/kiwi-mark.png';
      icon.alt = '';
      const text = document.createElement('span');
      text.className = 'recent-text';
      const name = document.createElement('span');
      name.className = 'recent-name';
      name.textContent = item.name;
      text.append(name);
      if (item.page && item.pages) {
        const meta = document.createElement('span');
        meta.className = 'recent-meta';
        meta.textContent = t('recentMeta', { page: item.page, pages: item.pages });
        text.append(meta);
      }
      open.append(icon, text);
      open.addEventListener('click', () => openPath(item.path));
      const remove = document.createElement('button');
      remove.className = 'recent-remove';
      remove.textContent = '×';
      remove.title = t('removeRecent');
      remove.setAttribute('aria-label', `${t('removeRecent')}: ${item.name}`);
      remove.addEventListener('click', () => window.kiwi.removeRecent(item.path).then(renderRecent));
      li.append(open, remove);
      return li;
    }),
  );
  $('recent').hidden = !state.recent.length;
}

// ---------------------------------------------------------------- Themes

function applyTheme() {
  const choice = state.prefs.theme;
  const theme = choice === 'system' ? (darkQuery.matches ? 'kiwi-dark' : 'kiwi-light') : choice;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.tone = state.prefs.pageTone;
  updateViewMenu();
}

function setPref(key, value) {
  state.prefs[key] = value;
  window.kiwi.setPref(key, value);
}

// ---------------------------------------------------------------- Sidebar

function setSidebar(open) {
  setPref('sidebar', open);
  el.sidebar.hidden = !open;
  el.sidebarBtn.setAttribute('aria-pressed', String(open));
  renderSidebar();
}

function setSidebarTab(tab) {
  setPref('sidebarTab', tab);
  renderSidebar();
}

let thumbObserver = null;
function renderSidebar() {
  if (thumbObserver) {
    thumbObserver.disconnect();
    thumbObserver = null;
  }
  if (el.sidebar.hidden) return;
  const tab = state.prefs.sidebarTab;
  el.sidebar.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  const panel = el.sidebarPanel;
  panel.replaceChildren();
  if (!state.views.length) return;
  if (tab === 'outline') renderOutline(panel);
  else if (tab === 'thumbs') renderThumbs(panel);
  else if (tab === 'notes') study.renderNotesList(panel, emptyNote);
  else renderBookmarks(panel);
}

function emptyNote(text) {
  const p = document.createElement('p');
  p.className = 'sidebar-empty';
  p.textContent = text;
  return p;
}

async function renderOutline(panel) {
  const doc = state.doc;
  if (!state.outline) state.outline = doc.getOutline().catch(() => null);
  const outline = await state.outline;
  if (state.doc !== doc || state.prefs.sidebarTab !== 'outline' || el.sidebar.hidden) return;
  panel.replaceChildren(outline && outline.length ? buildOutlineList(outline) : emptyNote(t('noOutline')));
}

function buildOutlineList(items) {
  const ul = document.createElement('ul');
  ul.className = 'outline-list';
  for (const item of items) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.textContent = item.title || '…';
    b.addEventListener('click', async () => {
      if (item.url) return openExternalLink(item.url);
      const page = await resolveDestination(item.dest);
      if (page) goToPage(page);
    });
    li.append(b);
    if (item.items && item.items.length) li.append(buildOutlineList(item.items));
    ul.append(li);
  }
  return ul;
}

function renderThumbs(panel) {
  const wrap = document.createElement('div');
  wrap.className = 'thumbs';
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        drawThumb(entry.target);
      }
    },
    { root: panel, rootMargin: '300px 0px' },
  );
  thumbObserver = observer;
  state.views.forEach((v, i) => {
    const b = document.createElement('button');
    b.className = 'thumb';
    b.dataset.page = String(i + 1);
    if (i + 1 === state.current) b.classList.add('is-current');
    const box = document.createElement('div');
    box.className = 'thumb-img';
    box.style.width = `${THUMB_WIDTH}px`;
    box.style.height = `${Math.round((THUMB_WIDTH * v.height) / v.width)}px`;
    const label = document.createElement('span');
    label.textContent = String(i + 1);
    b.append(box, label);
    b.addEventListener('click', () => goToPage(i + 1));
    wrap.append(b);
    observer.observe(b);
  });
  panel.append(wrap);
  panel.querySelector('.thumb.is-current')?.scrollIntoView({ block: 'center' });
}

async function drawThumb(button) {
  const view = state.views[Number(button.dataset.page) - 1];
  if (!view) return;
  const doc = state.doc;
  const base = view.page.getViewport({ scale: 1 });
  const viewport = view.page.getViewport({ scale: (THUMB_WIDTH * (window.devicePixelRatio || 1)) / base.width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  try {
    await view.page.render({ canvas, viewport, annotationMode: pdfjsLib.AnnotationMode.ENABLE_STORAGE }).promise;
    if (state.doc === doc) button.querySelector('.thumb-img')?.append(canvas);
  } catch (err) {
    if (err && err.name !== 'RenderingCancelledException') console.error(err);
  }
}

function renderBookmarks(panel) {
  const pages = [...state.bookmarks].sort((a, b) => a - b);
  if (!pages.length) {
    panel.append(emptyNote(t('noBookmarks')));
    return;
  }
  const ul = document.createElement('ul');
  ul.className = 'bookmark-list';
  for (const page of pages) {
    const li = document.createElement('li');
    const go = document.createElement('button');
    go.textContent = t('pageN', { page });
    go.addEventListener('click', () => goToPage(page));
    const remove = document.createElement('button');
    remove.className = 'remove';
    remove.textContent = '×';
    remove.title = t('removeBookmark');
    remove.addEventListener('click', () => {
      state.bookmarks.delete(page);
      state.views[page - 1]?.el.classList.remove('is-bookmarked');
      saveFileState();
      updateControls();
      renderSidebar();
    });
    li.append(go, remove);
    ul.append(li);
  }
  panel.append(ul);
}

// ---------------------------------------------------------------- Reading mode

let hintTimer = null;
function setReading(on) {
  if (on && !state.views.length) return;
  state.reading = on;
  document.body.classList.toggle('reading', on);
  el.toolbar.classList.remove('peek');
  window.kiwi.setFullscreen(on);
  closeMenu();
  clearTimeout(hintTimer);
  el.readingHint.classList.toggle('show', on);
  if (on) hintTimer = setTimeout(() => el.readingHint.classList.remove('show'), 3500);
  el.container.focus();
}

// ---------------------------------------------------------------- UI state

function updateControls() {
  const hasDoc = state.views.length > 0;
  const total = state.views.length;
  if (document.activeElement !== el.pageInput) {
    el.pageInput.value = hasDoc ? String(state.current) : '–';
  }
  el.pageInput.disabled = !hasDoc;
  el.pageTotal.textContent = hasDoc ? t('ofTotal', { total }) : '';
  el.prev.disabled = !hasDoc || state.current <= 1;
  el.next.disabled = !hasDoc || rowStart(state.current) >= rowStart(total);
  el.bookmarkBtn.disabled = !hasDoc;
  el.bookmarkBtn.setAttribute('aria-pressed', String(hasDoc && state.bookmarks.has(state.current)));
  updateViewMenu();
  el.zoomIn.disabled = !hasDoc;
  el.zoomOut.disabled = !hasDoc;
  el.zoomSelect.disabled = !hasDoc;
  $('menu-close').disabled = !hasDoc;
  $('btn-note').disabled = !hasDoc;
  $('btn-highlight').disabled = !hasDoc;
  $('btn-save').disabled = !hasDoc || !state.annots.dirty;
  $('menu-save').disabled = !hasDoc || !state.annots.dirty;
  $('menu-save-as').disabled = !hasDoc;
  for (const id of ['menu-highlight', 'menu-note', 'menu-bookmark']) $(id).disabled = !hasDoc;
  el.menu.querySelectorAll('[data-panel]').forEach((b) => (b.disabled = !hasDoc));
  updateZoomControls();
}

function updateViewMenu() {
  const hasDoc = state.views.length > 0;
  const check = (sel, fn) => el.viewMenu.querySelectorAll(sel).forEach((b) => b.setAttribute('aria-checked', String(fn(b))));
  check('[data-view]', (b) => b.dataset.view === state.viewMode);
  check('[data-theme-choice]', (b) => b.dataset.themeChoice === state.prefs.theme);
  check('[data-tone]', (b) => b.dataset.tone === state.prefs.pageTone);
  const rtl = $('menu-rtl-book');
  rtl.setAttribute('aria-checked', String(state.rtlBook));
  rtl.disabled = !hasDoc || state.viewMode !== 'spread';
  $('menu-reading').disabled = !hasDoc;
}

function updateZoomControls() {
  const mode = state.zoomMode;
  if (typeof mode === 'number') {
    const match = [...el.zoomSelect.options].find((o) => Number(o.value) && Math.abs(Number(o.value) - mode) < 0.001);
    if (match) {
      el.zoomSelect.value = match.value;
      el.zoomCustom.hidden = true;
    } else {
      el.zoomCustom.hidden = false;
      el.zoomCustom.textContent = `${Math.round(mode * 100)}%`;
      el.zoomSelect.value = 'custom';
    }
  } else {
    el.zoomCustom.hidden = true;
    el.zoomSelect.value = mode;
  }
  if (state.views.length) {
    el.zoomIn.disabled = state.scale >= MAX_ZOOM - 0.001;
    el.zoomOut.disabled = state.scale <= MIN_ZOOM + 0.001;
  }
}

function updateTitle() {
  const dirty = state.annots.dirty ? '• ' : '';
  window.kiwi.setTitle(state.fileName ? `${dirty}${state.fileName} — KIWI PDF Reader` : 'KIWI PDF Reader');
}

function setLoading(on) {
  el.loading.hidden = !on;
}

let toastTimer = null;
function showToast(message, ms = 4500) {
  el.toast.textContent = message;
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.toast.hidden = true), ms);
}

function applyLanguage(lang) {
  setLanguage(lang);
  buildShortcutsTable();
  updateControls();
  renderRecent(state.recent);
  renderSidebar();
  if (state.version) {
    $('about-version').textContent = state.edition
      ? t('versionEdition', { version: state.version, edition: t(`edition_${state.edition}`) })
      : t('version', { version: state.version });
  }
}

// ---------------------------------------------------------------- Dialogs

function openDialog(id) {
  closeMenu();
  const d = $(id);
  if (!d.open) d.showModal();
  return d;
}

function askPassword(wrong) {
  setLoading(false);
  const d = openDialog('dialog-password');
  const input = $('password-input');
  $('password-message').textContent = wrong ? t('passwordWrong') : t('passwordBody');
  input.value = '';
  d.returnValue = '';
  input.focus();
  return new Promise((resolve) => {
    d.addEventListener(
      'close',
      () => {
        const value = d.returnValue === 'ok' ? input.value : null;
        input.value = '';
        if (value !== null) setLoading(true);
        resolve(value);
      },
      { once: true },
    );
  });
}

function showDefaultAppDialog() {
  openDialog('dialog-default');
  $('default-yes').focus();
}

async function answerDefaultApp(answer) {
  $('dialog-default').close();
  await window.kiwi.answerDefaultApp(answer);
  if (answer === 'yes') {
    const ok = await window.kiwi.openDefaultAppsSettings();
    showToast(ok ? t('defaultOpened') : t('defaultFailed'), 8000);
  }
}

function buildShortcutsTable() {
  const rtl = document.documentElement.dir === 'rtl';
  const rows = [
    ['scGroupFile'],
    ['scOpen', ['Ctrl', 'O']],
    ['scClose', ['Ctrl', 'W']],
    ['scNextTab', ['Ctrl', 'Tab'], ['Ctrl', 'PageDown']],
    ['scPrevTab', ['Ctrl', 'Shift', 'Tab'], ['Ctrl', 'PageUp']],
    ['scGroupNav'],
    ['scNext', ['PageDown'], [rtl ? '←' : '→']],
    ['scPrev', ['PageUp'], [rtl ? '→' : '←']],
    ['scFirstLast', ['Home'], ['End']],
    ['scGoTo', ['Ctrl', 'G']],
    ['scBookmark', ['Ctrl', 'D']],
    ['scGroupStudy'],
    ['scHighlight', ['H']],
    ['scNote', ['N']],
    ['scSave', ['Ctrl', 'S']],
    ['scSaveAs', ['Ctrl', 'Shift', 'S']],
    ['scGroupText'],
    ['scCopy', ['Ctrl', 'C']],
    ['scSelectAll', ['Ctrl', 'A']],
    ['scScroll', [t('mouseWheel')], ['↑'], ['↓'], ['Space']],
    ['scGroupView'],
    ['scZoomIn', ['Ctrl', '+']],
    ['scZoomOut', ['Ctrl', '−']],
    ['scZoomWheel', ['Ctrl', t('mouseWheel')]],
    ['scZoomReset', ['Ctrl', '0']],
    ['scFitWidth', ['Ctrl', '1']],
    ['scFitPage', ['Ctrl', '2']],
    ['scSpread', ['Ctrl', '3']],
    ['scSidebar', ['F4']],
    ['scReading', ['F5']],
    ['scFullscreen', ['F11']],
    ['scLanguage', ['Ctrl', 'Shift', 'L']],
    ['scHelp', ['F1']],
  ];
  const table = $('shortcuts-table');
  table.replaceChildren();
  for (const [key, ...combos] of rows) {
    const tr = document.createElement('tr');
    if (!combos.length) {
      const th = document.createElement('th');
      th.colSpan = 2;
      th.textContent = t(key);
      tr.appendChild(th);
    } else {
      const label = document.createElement('td');
      label.textContent = t(key);
      const keys = document.createElement('td');
      for (const combo of combos) {
        const k = document.createElement('kbd');
        k.textContent = combo.join(' + ');
        keys.appendChild(k);
      }
      tr.append(label, keys);
    }
    table.appendChild(tr);
  }
}

// ---------------------------------------------------------------- Menu

function toggleMenu(menu = el.menu, btn = el.menuBtn) {
  const open = menu.hidden;
  closeMenu();
  menu.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
  if (open) menu.querySelector('button:not(:disabled)')?.focus();
}
function closeMenu() {
  el.menu.hidden = true;
  el.menuBtn.setAttribute('aria-expanded', 'false');
  el.viewMenu.hidden = true;
  el.viewBtn.setAttribute('aria-expanded', 'false');
}
function anyMenuOpen() {
  return !el.menu.hidden || !el.viewMenu.hidden;
}

// ---------------------------------------------------------------- Events

function bindEvents() {
  el.open.addEventListener('click', chooseAndOpen);
  el.openWelcome.addEventListener('click', chooseAndOpen);
  el.prev.addEventListener('click', () => stepPage(-1));
  el.next.addEventListener('click', () => stepPage(1));
  el.zoomIn.addEventListener('click', () => stepZoom(1));
  el.zoomOut.addEventListener('click', () => stepZoom(-1));
  el.zoomSelect.addEventListener('change', () => {
    const v = el.zoomSelect.value;
    if (v === 'width' || v === 'page') setZoom(v);
    else if (v !== 'custom') setZoom(Number(v));
    el.container.focus();
  });

  el.pageInput.addEventListener('focus', () => el.pageInput.select());
  el.pageInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const n = parseInt(toWesternDigits(el.pageInput.value), 10);
      if (Number.isFinite(n)) goToPage(n);
      el.pageInput.blur();
      el.container.focus();
    } else if (e.key === 'Escape') {
      el.pageInput.blur();
      el.container.focus();
    }
  });
  el.pageInput.addEventListener('blur', updateControls);

  el.lang.addEventListener('click', toggleLanguage);
  el.menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMenu();
  });
  el.viewBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMenu(el.viewMenu, el.viewBtn);
  });
  document.addEventListener('click', (e) => {
    if (anyMenuOpen() && !el.menu.contains(e.target) && !el.viewMenu.contains(e.target)) closeMenu();
  });
  el.viewMenu.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setViewMode(b.dataset.view)));
  el.viewMenu.querySelectorAll('[data-theme-choice]').forEach((b) =>
    b.addEventListener('click', () => {
      setPref('theme', b.dataset.themeChoice);
      applyTheme();
    }),
  );
  el.viewMenu.querySelectorAll('[data-tone]').forEach((b) =>
    b.addEventListener('click', () => {
      setPref('pageTone', b.dataset.tone);
      applyTheme();
    }),
  );
  $('menu-rtl-book').addEventListener('click', () => setRtlBook(!state.rtlBook));
  $('menu-reading').addEventListener('click', () => setReading(true));
  darkQuery.addEventListener('change', applyTheme);

  el.sidebarBtn.addEventListener('click', () => setSidebar(el.sidebar.hidden));
  el.sidebar.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => setSidebarTab(b.dataset.tab)));
  el.bookmarkBtn.addEventListener('click', toggleBookmark);

  // Reading mode: the toolbar slides in when the mouse reaches the top.
  document.addEventListener('mousemove', (e) => {
    if (!state.reading) return;
    if (e.clientY < 8) el.toolbar.classList.add('peek');
    else if (e.clientY > el.toolbar.offsetHeight + 24 && !anyMenuOpen()) el.toolbar.classList.remove('peek');
  });
  window.addEventListener('beforeunload', () => saveFileState(true));
  study.initStudy({
    state, el, $, pdfjsLib, showToast,
    goToPage: (n) => goToPage(n),
    onChange: () => {
      storeActiveTab();
      annotsChanged();
    },
  });
  $('menu-open').addEventListener('click', () => {
    closeMenu();
    chooseAndOpen();
  });
  $('menu-fullscreen').addEventListener('click', () => {
    closeMenu();
    window.kiwi.toggleFullscreen();
  });
  $('menu-close').addEventListener('click', () => {
    closeMenu();
    closeDocument();
  });
  $('menu-default').addEventListener('click', showDefaultAppDialog);
  $('menu-save').addEventListener('click', () => {
    closeMenu();
    saveDocument();
  });
  $('menu-save-as').addEventListener('click', () => {
    closeMenu();
    saveDocument(activeTab(), { saveAs: true });
  });
  $('btn-save').addEventListener('click', () => saveDocument());
  // Keep the text selection when the button is pressed.
  $('btn-highlight').addEventListener('mousedown', (e) => e.preventDefault());
  $('btn-highlight').addEventListener('click', () => study.highlightSelection());
  $('btn-note').addEventListener('mousedown', (e) => e.preventDefault());
  $('btn-note').addEventListener('click', () => study.noteAction());
  $('menu-shortcuts').addEventListener('click', () => openDialog('dialog-shortcuts'));
  $('menu-about').addEventListener('click', () => openDialog('dialog-about'));

  $('default-yes').addEventListener('click', () => answerDefaultApp('yes'));
  $('default-later').addEventListener('click', () => answerDefaultApp('later'));
  $('default-no').addEventListener('click', () => answerDefaultApp('no'));
  // Closing the first-launch question with Esc counts as "ask me later".
  $('dialog-default').addEventListener('cancel', () => window.kiwi.answerDefaultApp('later'));

  document.querySelectorAll('[data-close]').forEach((b) =>
    b.addEventListener('click', () => b.closest('dialog').close()),
  );

  el.container.addEventListener('scroll', scheduleRender, { passive: true });
  el.container.addEventListener(
    'wheel',
    (e) => {
      if (!state.views.length) return;
      if (e.ctrlKey) {
        e.preventDefault();
        const factor = Math.exp(-e.deltaY * 0.0015);
        setZoom(state.scale * factor);
        return;
      }
      if (state.viewMode === 'single') wheelPaging(e);
    },
    { passive: false },
  );

  // Refit when the viewer changes size: window resize, sidebar, reading mode.
  let resizeTimer = null;
  new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (typeof state.zoomMode !== 'number') applyZoom({ keepPosition: true });
      else scheduleRender();
    }, 80);
  }).observe(el.container);

  // Drag and drop
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    el.dropOverlay.hidden = false;
  });
  window.addEventListener('dragover', (e) => {
    if (hasFiles(e)) e.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) el.dropOverlay.hidden = true;
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    el.dropOverlay.hidden = true;
    // Each dropped PDF opens in its own tab.
    const files = [...(e.dataTransfer?.files || [])];
    (async () => {
      for (const file of files) {
        const filePath = window.kiwi.pathForFile(file);
        if (filePath) await openPath(filePath);
      }
    })();
  });

  document.addEventListener('keydown', onKeyDown);
  bindTextSelection();
  bindCopy();
  window.kiwi.onOpenFile((filePath) => openPath(filePath));
  window.kiwi.onConfirmClose(confirmCloseAll);
  window.kiwi.onContextMenu(showContextMenu);
  window.kiwi.onContextAction(runContextAction);
  // Menu commands that work on the selected text keep the selection.
  el.menu.addEventListener('mousedown', (e) => e.preventDefault());
  $('menu-highlight').addEventListener('click', () => {
    closeMenu();
    study.highlightSelection();
  });
  $('menu-note').addEventListener('click', () => {
    closeMenu();
    study.noteAction();
  });
  $('menu-bookmark').addEventListener('click', () => {
    closeMenu();
    toggleBookmark();
  });
  el.menu.querySelectorAll('[data-panel]').forEach((b) =>
    b.addEventListener('click', () => {
      closeMenu();
      setSidebarTab(b.dataset.panel);
      if (el.sidebar.hidden) setSidebar(true);
    }),
  );
  $('btn-tab-new').addEventListener('click', chooseAndOpen);
}

// Right-click on the document: highlight and note commands, then copy.
let contextPoint = null;
function showContextMenu(point) {
  contextPoint = point;
  const items = [];
  const onPage = document.elementFromPoint(point.x, point.y)?.closest('.pages .page');
  const sel = window.getSelection();
  if (study.hasPageSelection()) {
    items.push({ id: 'highlight', label: t('highlightSelection'), accelerator: 'H' });
    items.push({ id: 'note-selection', label: t('highlightWithNote'), accelerator: 'N' });
    items.push({ type: 'separator' });
    items.push({ id: 'copy', label: t('copy'), accelerator: 'CmdOrCtrl+C' });
  } else if (sel && !sel.isCollapsed && sel.toString().trim()) {
    items.push({ id: 'copy', label: t('copy'), accelerator: 'CmdOrCtrl+C' });
  } else if (onPage) {
    items.push({ id: 'note-here', label: t('addNoteHere') });
    items.push({ type: 'separator' });
    items.push({ id: 'bookmark', label: t('bookmarkPage'), accelerator: 'CmdOrCtrl+D' });
  }
  if (items.length) window.kiwi.showContextMenu(items);
}

function runContextAction(id) {
  if (id === 'highlight') study.highlightSelection();
  else if (id === 'note-selection') study.noteAction();
  else if (id === 'note-here' && contextPoint) study.addNoteAtPoint(contextPoint.x, contextPoint.y);
  else if (id === 'bookmark') toggleBookmark();
}

// In single-page view, scrolling past the end of a page turns it.
let lastFlip = 0;
function wheelPaging(e) {
  const c = el.container;
  const down = e.deltaY > 0;
  const atEdge = down ? c.scrollTop + c.clientHeight >= c.scrollHeight - 2 : c.scrollTop <= 0;
  if (!atEdge || e.deltaY === 0) return;
  e.preventDefault();
  const now = Date.now();
  if (now - lastFlip < 400) return;
  lastFlip = now;
  if (down && state.current < state.views.length) goToPage(state.current + 1);
  else if (!down && state.current > 1) goToPage(state.current - 1, { atEnd: true });
}

function hasFiles(e) {
  return e.dataTransfer && [...e.dataTransfer.types].includes('Files');
}

function toWesternDigits(s) {
  return s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function toggleLanguage() {
  const next = getLanguage() === 'ar' ? 'en' : 'ar';
  applyLanguage(next);
  window.kiwi.setLanguage(next);
}

function onKeyDown(e) {
  if (document.querySelector('dialog[open]')) return; // dialogs handle their own keys
  const ctrl = e.ctrlKey || e.metaKey;
  const target = e.target;
  const typing = target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;
  const hasDoc = state.views.length > 0;
  // Left/right arrows follow the book's direction in two-page view and
  // the interface direction otherwise.
  const rtlPages = state.viewMode === 'spread' ? state.rtlBook : document.documentElement.dir === 'rtl';

  const handled = () => {
    e.preventDefault();
    e.stopPropagation();
  };

  if (e.key === 'Escape' && anyMenuOpen()) {
    const btn = el.viewMenu.hidden ? el.menuBtn : el.viewBtn;
    closeMenu();
    btn.focus();
    return handled();
  }
  if (e.key === 'Escape' && study.isNoteMode()) return handled(), study.setNoteMode(false);
  if (e.key === 'Escape' && state.reading) return handled(), setReading(false);

  if (ctrl) {
    const k = e.key.toLowerCase();
    if (k === 'o') return handled(), chooseAndOpen();
    if (k === 'w' && hasDoc) return handled(), closeDocument();
    if (e.key === 'Tab') return handled(), cycleTab(e.shiftKey ? -1 : 1);
    if (e.key === 'PageDown') return handled(), cycleTab(1);
    if (e.key === 'PageUp') return handled(), cycleTab(-1);
    if (e.shiftKey && (k === 'l' || e.code === 'KeyL')) return handled(), toggleLanguage();
    if (!hasDoc) return;
    if (k === '=' || k === '+' || e.code === 'NumpadAdd') return handled(), stepZoom(1);
    if (k === '-' || e.code === 'NumpadSubtract') return handled(), stepZoom(-1);
    if (k === '0' || e.code === 'Numpad0') return handled(), setZoom(1);
    if (k === '1' || e.code === 'Numpad1') return handled(), setZoom('width');
    if (k === '2' || e.code === 'Numpad2') return handled(), setZoom('page');
    if (k === '3' || e.code === 'Numpad3') return handled(), setViewMode(state.viewMode === 'spread' ? 'continuous' : 'spread');
    if (k === 'd') return handled(), toggleBookmark();
    if (k === 's' || e.code === 'KeyS') return handled(), saveDocument(activeTab(), { saveAs: e.shiftKey });
    if (k === 'a' && !typing) {
      handled();
      selectAllText();
      return;
    }
    if (k === 'g') {
      handled();
      el.pageInput.focus();
      return;
    }
    return;
  }

  if (e.key === 'F11') return handled(), window.kiwi.toggleFullscreen();
  if (e.key === 'F4') return handled(), setSidebar(el.sidebar.hidden);
  if (e.key === 'F5' && hasDoc) return handled(), setReading(!state.reading);
  if (e.key === 'F1' || (e.key === '?' && !typing)) return handled(), openDialog('dialog-shortcuts');
  if (typing || !hasDoc) return;
  if (!e.altKey && e.code === 'KeyH') return handled(), study.highlightSelection();
  if (!e.altKey && e.code === 'KeyN') return handled(), study.noteAction();

  switch (e.key) {
    case 'PageDown':
      return handled(), stepPage(1);
    case 'PageUp':
      return handled(), stepPage(-1);
    case 'ArrowRight':
      if (el.container.scrollWidth > el.container.clientWidth + 1) return; // let it scroll sideways
      return handled(), stepPage(rtlPages ? -1 : 1);
    case 'ArrowLeft':
      if (el.container.scrollWidth > el.container.clientWidth + 1) return;
      return handled(), stepPage(rtlPages ? 1 : -1);
    case 'Home':
      return handled(), goToPage(1);
    case 'End':
      return handled(), goToPage(state.views.length);
    default:
      // Space, arrows up/down and the mouse wheel scroll the viewer natively.
      if (target !== el.container && [' ', 'ArrowDown', 'ArrowUp'].includes(e.key) && target === document.body) {
        el.container.focus();
      }
  }
}

// ---------------------------------------------------------------- Start

async function init() {
  bindEvents();
  const initial = await window.kiwi.getInitialState();
  state.version = initial.version;
  state.edition = initial.edition;
  state.prefs = { ...state.prefs, ...(initial.prefs || {}) };
  state.viewMode = state.prefs.viewMode;
  state.recent = initial.recent || [];
  applyTheme();
  el.sidebar.hidden = !state.prefs.sidebar;
  el.sidebarBtn.setAttribute('aria-pressed', String(state.prefs.sidebar));
  applyLanguage(initial.language);
  updateControls();

  if (initial.file) await openPath(initial.file);

  if (initial.askDefaultApp) {
    // Give the window a moment to appear before asking, politely.
    setTimeout(showDefaultAppDialog, 700);
  }
}

init();
