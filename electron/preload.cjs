const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nexus', {
  getInfo: () => ipcRenderer.invoke('nexus:info'),
});
