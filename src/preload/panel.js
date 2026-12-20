const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('eggyPanel', {
  onItems: (fn) => ipcRenderer.on('panel:items', (event, payload) => fn(payload)),
  pick: (index) => ipcRenderer.send('panel:pick', { index }),
  close: () => ipcRenderer.send('panel:close'),
  resize: (height) => ipcRenderer.send('panel:resize', { height })
})
