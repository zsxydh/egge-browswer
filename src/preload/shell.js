const { contextBridge, ipcRenderer } = require('electron')

const listeners = new Set()

ipcRenderer.on('ui:state', (event, state) => {
  for (const fn of listeners) {
    try {
      fn(state)
    } catch (e) {
      console.error(e)
    }
  }
})

const commandHandlers = new Set()

ipcRenderer.on('ui:command', (event, cmd) => {
  for (const fn of commandHandlers) {
    try {
      fn(cmd)
    } catch (e) {
      console.error(e)
    }
  }
})

contextBridge.exposeInMainWorld('eggy', {
  action: (name, payload) => ipcRenderer.invoke('ui:action', name, payload || {}),
  chromeHeight: (h, side) => ipcRenderer.send('ui:chrome-height', h, side),
  ready: () => ipcRenderer.send('ui:ready'),
  onState: (fn) => {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
  onCommand: (fn) => {
    commandHandlers.add(fn)
    return () => commandHandlers.delete(fn)
  },
  platform: process.platform
})
