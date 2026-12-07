'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('kiwi', {
  getInitialState: () => ipcRenderer.invoke('app:get-initial-state'),
  setLanguage: (lang) => ipcRenderer.invoke('settings:set-language', lang),
  openPdfDialog: (title) => ipcRenderer.invoke('dialog:open-pdf', title),
  readFile: (filePath) => ipcRenderer.invoke('file:read', filePath),
  setTitle: (title) => ipcRenderer.invoke('window:set-title', title),
  toggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen'),
  answerDefaultApp: (answer) => ipcRenderer.invoke('default-app:answer', answer),
  openDefaultAppsSettings: () => ipcRenderer.invoke('default-app:open-settings'),
  openExternal: (url) => ipcRenderer.invoke('link:open-external', url),
  // Path of a file dropped onto the window.
  pathForFile: (file) => webUtils.getPathForFile(file),
  onOpenFile: (callback) => ipcRenderer.on('open-file', (_e, filePath) => callback(filePath)),
});
