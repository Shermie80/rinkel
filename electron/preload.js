const { contextBridge, ipcRenderer } = require('electron');

const invoke =
  (channel) =>
  (...args) =>
    ipcRenderer.invoke(channel, ...args);

const on = (channel) => (cb) => {
  const listener = () => cb();
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('api', {
  appInfo: invoke('app:info'),
  closeReady: () => ipcRenderer.send('app:close-ready'),
  onFlush: on('app:flush'),
  onFocus: on('win:focus'),

  listAll: invoke('notes:list'),
  createNote: invoke('notes:create'),
  saveNote: invoke('notes:save'),
  deleteNote: invoke('notes:delete'),

  listTrash: invoke('trash:list'),
  restoreNote: invoke('trash:restore'),
  deleteForever: invoke('trash:delete'),
  emptyTrash: invoke('trash:empty'),

  listHistory: invoke('history:list'),

  createFolder: invoke('folders:create'),
  renameFolder: invoke('folders:rename'),
  deleteFolder: invoke('folders:delete'),

  openNotesDir: invoke('dir:open'),
  chooseNotesDir: invoke('dir:choose'),
  exportNote: invoke('export:note'),
  showInFolder: invoke('shell:show'),
});
