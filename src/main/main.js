'use strict';

const { app, BrowserWindow, ipcMain, dialog, Menu, shell, nativeTheme, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const { pathToFileURL } = require('url');
const settings = require('./settings');
const defaultApp = require('./default-app');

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
let pendingFile = findPdfArg(process.argv);

function findPdfArg(argv) {
  // argv[0] is the exe; in development argv[1] is "." (the app folder).
  const args = argv.slice(app.isPackaged ? 1 : 2);
  return args.find((a) => !a.startsWith('-') && a.toLowerCase().endsWith('.pdf')) || null;
}

function createWindow() {
  const state = settings.get('window') || {};
  nativeTheme.themeSource = 'light';

  mainWindow = new BrowserWindow({
    width: state.width || 1200,
    height: state.height || 820,
    x: state.x,
    y: state.y,
    minWidth: 640,
    minHeight: 480,
    title: 'KIWI PDF Reader',
    icon: path.join(__dirname, '..', 'renderer', 'assets', 'kiwi-mark.png'),
    backgroundColor: '#F7EFC8',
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

  mainWindow.on('close', () => {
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
    isPackaged: app.isPackaged,
  };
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
  return { name: path.basename(filePath), path: filePath, data: new Uint8Array(data) };
});

ipcMain.handle('window:set-title', (_e, title) => {
  if (mainWindow && typeof title === 'string') mainWindow.setTitle(title);
});

ipcMain.handle('window:toggle-fullscreen', () => {
  if (mainWindow) mainWindow.setFullScreen(!mainWindow.isFullScreen());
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
  } else if (params.selectionText && params.selectionText.trim()) {
    items.push({ label: L.copy, role: 'copy' });
  }
  if (items.length) Menu.buildFromTemplate(items).popup({ window: mainWindow });
}

// ---------- App lifecycle ----------

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  registerAppProtocol();
  createWindow();
});

app.on('window-all-closed', () => app.quit());
