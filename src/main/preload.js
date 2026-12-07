'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('kiwi', {
  getInitialState: () => ipcRenderer.invoke('app:get-initial-state'),
  setLanguage: (lang) => ipcRenderer.invoke('settings:set-language', lang),
  openPdfDialog: (title) => ipcRenderer.invoke('dialog:open-pdf', title),
  readFile: (filePath) => ipcRenderer.invoke('file:read', filePath),
  setTitle: (title) => ipcRenderer.invoke('window:set-title', title),
  toggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen'),
  setFullscreen: (on) => ipcRenderer.invoke('window:set-fullscreen', on),
  answerDefaultApp: (answer) => ipcRenderer.invoke('default-app:answer', answer),
  openDefaultAppsSettings: () => ipcRenderer.invoke('default-app:open-settings'),
  openExternal: (url) => ipcRenderer.invoke('link:open-external', url),
  setPref: (key, value) => ipcRenderer.invoke('prefs:set', key, value),
  getFileState: (filePath) => ipcRenderer.invoke('file-state:get', filePath),
  updateFileState: (filePath, patch) => ipcRenderer.invoke('file-state:update', filePath, patch),
  listRecent: () => ipcRenderer.invoke('recent:list'),
  removeRecent: (filePath) => ipcRenderer.invoke('recent:remove', filePath),
  // Path of a file dropped onto the window.
  pathForFile: (file) => webUtils.getPathForFile(file),
  onOpenFile: (callback) => ipcRenderer.on('open-file', (_e, filePath) => callback(filePath)),
  setTabCount: (count, unsaved) => ipcRenderer.invoke('tabs:set-count', count, unsaved),
  savePdfDialog: (title, defaultPath) => ipcRenderer.invoke('dialog:save-pdf', title, defaultPath),
  saveAnnotations: (sourcePath, outPath, data) => ipcRenderer.invoke('annotations:save', sourcePath, outPath, data),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  onContextMenu: (callback) => ipcRenderer.on('context-menu', (_e, point) => callback(point)),
  showContextMenu: (items) => ipcRenderer.invoke('context-menu:show', items),
  onContextAction: (callback) => ipcRenderer.on('context-action', (_e, id) => callback(id)),
  onConfirmClose: (callback) => ipcRenderer.on('confirm-close', () => callback()),
});
