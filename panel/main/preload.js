'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('panel', {
  call: (name, ...args) => ipcRenderer.invoke('panel:call', name, ...args),
  onState: listener => { ipcRenderer.on('panel:state', (_, patch) => listener(patch)); },
  onEvent: listener => { ipcRenderer.on('panel:event', (_, name, value) => listener(name, value)); },
});
