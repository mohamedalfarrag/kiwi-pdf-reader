'use strict';

const { app, BrowserWindow, ipcMain, dialog, Menu, shell, nativeTheme, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const { pathToFileURL } = require('url');
const settings = require('./settings');
const defaultApp = require('./default-app');
const { saveAnnotations } = require('./annotations');

// Allow only one KIWI window; extra launches (e.g. double-clicking another
// PDF in Explorer) hand their file to the running instance.
if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}

const MAX_FILE_BYTES = 1024 * 1024 * 1024; // 1 GB safety limit
const APP_ROOT = path.join(__dirname, '..', '..');
// The interface is served from a private "kiwi://app/" scheme instead of
// file:// so that ES modules, the PDF.js worker and its data files load
// reliably. Only these folders inside the app can be served.
const SERVED_DIRS = [
  path.join(APP_ROOT, 'src', 'renderer'),
  path.join(APP_ROOT, 'node_modules', 'pdfjs-dist'),
];

protocol.registerSchemesAsPrivileged([
  { scheme: 'kiwi', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

function registerAppProtocol() {
  protocol.handle('kiwi', (request) => {
    const url = new URL(request.url);
    const target = path.normalize(path.join(APP_ROOT, decodeURIComponent(url.pathname)));
    const allowed = url.host === 'app' && SERVED_DIRS.some((dir) => target.startsWith(dir + path.sep));
    if (!allowed) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(target).toString());
  });
}
let mainWindow = null;
let openTabs = 0;
let unsavedTabs = 0;
let allowClose = false;
let pendingFile = findPdfArg(process.argv);

function findPdfArg(argv) {
  // argv[0] is the exe; in development argv[1] is "." (the app folder).
  const args = argv.slice(app.isPackaged ? 1 : 2);
  return args.find((a) => !a.startsWith('-') && a.toLowerCase().endsWith('.pdf')) || null;
}

function createWindow() {
  const state = settings.get('window') || {};
  // Follow Windows light/dark so the "system" theme choice works.
  nativeTheme.themeSource = 'system';
  const theme = (settings.get('prefs') || {}).theme;
  const dark = theme === 'kiwi-dark' || theme === 'classic-dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors);
  const background = theme === 'classic-dark' ? '#121212' : dark ? '#1B1D16' : '#F7EFC8';

  mainWindow = new BrowserWindow({
    width: state.width || 1200,
    height: state.height || 820,
    x: state.x,
    y: state.y,
    minWidth: 640,
    minHeight: 480,
    title: 'KIWI PDF Reader',
    icon: path.join(__dirname, '..', 'renderer', 'assets', 'kiwi-mark.png'),
    backgroundColor: background,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  if (state.maximized) mainWindow.maximize();
  mainWindow.once('ready-to-show', () => mainWindow.show());

  // Never navigate away from the app or open new windows inside it.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (e) => e.preventDefault());
  // The renderer sets the window title (file name) itself through IPC.
  mainWindow.on('page-title-updated', (e) => e.preventDefault());
  mainWindow.webContents.on('context-menu', (_e, params) => showContextMenu(params));

  mainWindow.on('close', (e) => {
    // Several files open, or unsaved highlights and notes: ask first.
    if ((openTabs > 1 || unsavedTabs > 0) && !allowClose) {
      e.preventDefault();
      mainWindow.webContents.send('confirm-close');
      return;
    }
    const maximized = mainWindow.isMaximized();
    const bounds = maximized ? state : mainWindow.getBounds();
    settings.set('window', { ...bounds, maximized });
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Pinch-zoom would scale the whole interface; KIWI zooms the PDF instead.
  mainWindow.webContents.on('did-finish-load', () => {
    mainWindow.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {});
  });
  mainWindow.loadURL('kiwi://app/src/renderer/index.html');
}

function sendOpenFile(filePath) {
  if (mainWindow && !mainWindow.webContents.isLoading()) {
    mainWindow.webContents.send('open-file', filePath);
  } else {
    pendingFile = filePath;
  }
}

app.on('second-instance', (_event, argv) => {
  const file = findPdfArg(argv);
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
  if (file) sendOpenFile(file);
});

// ---------- IPC ----------

ipcMain.handle('app:get-initial-state', () => {
  const file = pendingFile;
  pendingFile = null;
  return {
    file,
    language: settings.get('language') || (app.getLocale().startsWith('ar') ? 'ar' : 'en'),
    // Ask about the default app only on the first launch, and never again
    // once the person has answered.
    askDefaultApp: !settings.get('defaultAppPromptAnswered'),
    version: app.getVersion(),
    edition: require('../../package.json').kiwiEdition || '',
    isPackaged: app.isPackaged,
    prefs: { ...DEFAULT_PREFS, ...(settings.get('prefs') || {}) },
    recent: recentFiles(),
  };
});

// ---------- Preferences & reading state ----------

const DEFAULT_PREFS = {
  theme: 'kiwi-light', // kiwi-light | kiwi-dark | classic-dark | system
  pageTone: 'normal', // normal | warm | night
  viewMode: 'continuous', // continuous | single | spread
  sidebar: false,
  sidebarTab: 'outline',
};
const PREF_VALUES = {
  theme: ['kiwi-light', 'kiwi-dark', 'classic-dark', 'system'],
  pageTone: ['normal', 'warm', 'night'],
  viewMode: ['continuous', 'single', 'spread'],
  sidebar: [true, false],
  sidebarTab: ['outline', 'thumbs', 'bookmarks', 'notes'],
};
const MAX_FILES = 200;
const MAX_RECENT = 8;

ipcMain.handle('prefs:set', (_e, key, value) => {
  if (!PREF_VALUES[key] || !PREF_VALUES[key].includes(value)) return;
  settings.set('prefs', { ...(settings.get('prefs') || {}), [key]: value });
});

// Reading state per file: last page, zoom, view, bookmarks. Keyed by path.
function fileKey(filePath) {
  return path.resolve(filePath).toLowerCase();
}
function allFiles() {
  return settings.get('files') || {};
}
function recentFiles() {
  return Object.values(allFiles())
    .filter((f) => !f.hidden)
    .sort((a, b) => b.time - a.time)
    .slice(0, MAX_RECENT)
    .map(({ path: p, name, page, pages }) => ({ path: p, name, page, pages }));
}

ipcMain.handle('file-state:get', (_e, filePath) => {
  if (typeof filePath !== 'string') return null;
  return allFiles()[fileKey(filePath)] || null;
});

ipcMain.handle('file-state:update', (_e, filePath, patch) => {
  if (typeof filePath !== 'string' || !patch || typeof patch !== 'object') return;
  const files = allFiles();
  const key = fileKey(filePath);
  const prev = files[key] || {};
  const next = { ...prev, path: filePath, name: path.basename(filePath), time: Date.now(), hidden: false };
  if (Number.isInteger(patch.page) && patch.page > 0) next.page = patch.page;
  if (Number.isInteger(patch.pages) && patch.pages > 0) next.pages = patch.pages;
  if (typeof patch.zoom === 'number' || ['width', 'page'].includes(patch.zoom)) next.zoom = patch.zoom;
  if (['continuous', 'single', 'spread'].includes(patch.viewMode)) next.viewMode = patch.viewMode;
  if (typeof patch.rtlBook === 'boolean') next.rtlBook = patch.rtlBook;
  if (Array.isArray(patch.bookmarks)) {
    next.bookmarks = [...new Set(patch.bookmarks.filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
  }
  files[key] = next;
  // Keep the store small: drop the oldest entries.
  const keys = Object.keys(files);
  if (keys.length > MAX_FILES) {
    keys.sort((a, b) => files[a].time - files[b].time).slice(0, keys.length - MAX_FILES).forEach((k) => delete files[k]);
  }
  settings.set('files', files);
});

ipcMain.handle('recent:list', () => recentFiles());

ipcMain.handle('recent:remove', (_e, filePath) => {
  const files = allFiles();
  const key = fileKey(String(filePath));
  // Keep the reading position and bookmarks; just hide it from the list.
  if (files[key]) files[key].hidden = true;
  settings.set('files', files);
  return recentFiles();
});

ipcMain.handle('settings:set-language', (_e, lang) => {
  if (lang === 'ar' || lang === 'en') settings.set('language', lang);
});

ipcMain.handle('dialog:open-pdf', async (_e, title) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title,
    properties: ['openFile'],
    filters: [
      { name: 'PDF', extensions: ['pdf'] },
      { name: '*', extensions: ['*'] },
    ],
  });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle('file:read', async (_e, filePath) => {
  if (typeof filePath !== 'string' || !filePath) throw new Error('Invalid path');
  const stat = await fs.stat(filePath);
  if (!stat.isFile()) throw new Error('Not a file');
  if (stat.size > MAX_FILE_BYTES) throw new Error('File too large');
  const data = await fs.readFile(filePath);
  writablePaths.add(fileKey(filePath));
  return { name: path.basename(filePath), path: filePath, data: new Uint8Array(data) };
});

// ---------- Saving highlights and notes (Study edition) ----------

// The renderer may only write to files it opened or that the person picked
// in a Save As dialog.
const writablePaths = new Set();

ipcMain.handle('dialog:save-pdf', async (_e, title, defaultPath) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title,
    defaultPath: typeof defaultPath === 'string' ? defaultPath : undefined,
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (result.canceled || !result.filePath) return null;
  writablePaths.add(fileKey(result.filePath));
  return result.filePath;
});

ipcMain.handle('annotations:save', async (_e, sourcePath, outPath, data) => {
  if (typeof sourcePath !== 'string' || typeof outPath !== 'string' || !data || typeof data !== 'object') {
    return { ok: false, error: 'invalid' };
  }
  if (!writablePaths.has(fileKey(sourcePath)) || !writablePaths.has(fileKey(outPath))) {
    return { ok: false, error: 'denied' };
  }
  try {
    await saveAnnotations(sourcePath, outPath, data);
    return { ok: true };
  } catch (err) {
    console.error(err);
    const encrypted = err && (err.code === 'KIWI_ENCRYPTED' || err.name === 'EncryptedPDFError' || /encrypt/i.test(err.message));
    const busy = err && ['EBUSY', 'EPERM', 'EACCES'].includes(err.code);
    return { ok: false, error: encrypted ? 'encrypted' : busy ? 'busy' : 'failed' };
  }
});

ipcMain.handle('window:set-title', (_e, title) => {
  if (mainWindow && typeof title === 'string') mainWindow.setTitle(title);
});

ipcMain.handle('window:toggle-fullscreen', () => {
  if (mainWindow) mainWindow.setFullScreen(!mainWindow.isFullScreen());
});

ipcMain.handle('tabs:set-count', (_e, count, unsaved = 0) => {
  openTabs = Number.isInteger(count) ? count : 0;
  unsavedTabs = Number.isInteger(unsaved) ? unsaved : 0;
});

ipcMain.handle('window:close', () => {
  allowClose = true;
  if (mainWindow) mainWindow.close();
});

ipcMain.handle('window:set-fullscreen', (_e, on) => {
  if (mainWindow) mainWindow.setFullScreen(Boolean(on));
});

ipcMain.handle('default-app:answer', (_e, answer) => {
  // answer: 'yes' | 'no' | 'later'. Only "later" keeps the question for the
  // next launch. Nothing here changes the default app by itself.
  if (answer === 'yes' || answer === 'no') settings.set('defaultAppPromptAnswered', true);
});

ipcMain.handle('default-app:open-settings', () => defaultApp.openDefaultAppsSettings());

// Links from inside a PDF. The renderer has already asked the person.
ipcMain.handle('link:open-external', (_e, url) => {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (!['http:', 'https:', 'mailto:'].includes(parsed.protocol)) return false;
  return shell.openExternal(parsed.href).then(() => true, () => false);
});

// Right-click menu with Copy / Select all for PDF text and the page field.
const CONTEXT_LABELS = {
  en: { copy: 'Copy', selectAll: 'Select all', cut: 'Cut', paste: 'Paste' },
  ar: { copy: 'نسخ', selectAll: 'تحديد الكل', cut: 'قص', paste: 'لصق' },
};
function showContextMenu(params) {
  const L = CONTEXT_LABELS[settings.get('language')] || CONTEXT_LABELS.en;
  const items = [];
  if (params.isEditable) {
    items.push({ label: L.cut, role: 'cut', enabled: params.editFlags.canCut });
    items.push({ label: L.copy, role: 'copy', enabled: params.editFlags.canCopy });
    items.push({ label: L.paste, role: 'paste', enabled: params.editFlags.canPaste });
    items.push({ type: 'separator' });
    items.push({ label: L.selectAll, role: 'selectAll' });
  } else {
    // On the document, the interface chooses the items (highlight, note, copy).
    mainWindow.webContents.send('context-menu', { x: params.x, y: params.y });
    return;
  }
  if (items.length) Menu.buildFromTemplate(items).popup({ window: mainWindow });
}

// Menu items sent by the interface: { id, label, accelerator } or a separator.
ipcMain.handle('context-menu:show', (_e, list) => {
  if (!mainWindow || !Array.isArray(list) || !list.length) return;
  const items = list.map((it) => {
    if (it.type === 'separator') return { type: 'separator' };
    const base = { label: String(it.label), accelerator: it.accelerator || undefined, registerAccelerator: false };
    if (it.id === 'copy') return { ...base, role: 'copy' };
    return { ...base, click: () => mainWindow?.webContents.send('context-action', String(it.id)) };
  });
  Menu.buildFromTemplate(items).popup({ window: mainWindow });
});

// ---------- App lifecycle ----------

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  registerAppProtocol();
  createWindow();
});

app.on('window-all-closed', () => app.quit());
