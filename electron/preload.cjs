const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nexus', {
  getInfo: () => ipcRenderer.invoke('nexus:info'),
  listProjects: () => ipcRenderer.invoke('nexus:projects:list'),
  createProject: input => ipcRenderer.invoke('nexus:projects:create', input),
  updateProject: (id, input) => ipcRenderer.invoke('nexus:projects:update', id, input),
  listNotes: projectId => ipcRenderer.invoke('nexus:notes:list', projectId),
  createNote: (projectId, input) => ipcRenderer.invoke('nexus:notes:create', projectId, input),
  updateNote: (projectId, id, input) => ipcRenderer.invoke('nexus:notes:update', projectId, id, input),
  getMemory: () => ipcRenderer.invoke('nexus:memory:get'),
});
