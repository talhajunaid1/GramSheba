// Preload: exposes a tiny, fixed API to the web app. No Node.js access reaches the page.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gramsheba', {
  print: () => ipcRenderer.invoke('gs:print'),
  savePdf: filename => ipcRenderer.invoke('gs:savePdf', String(filename || 'GramSheba')),
  info: () => ipcRenderer.invoke('gs:info'),
  openDataFolder: () => ipcRenderer.invoke('gs:openDataFolder')
});
