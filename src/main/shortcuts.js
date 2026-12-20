const { app } = require('electron')

const bound = new WeakSet()

function nextTab(dir) {
  const { getTabs } = require('./window')
  const tabs = getTabs()
  if (!tabs || tabs.tabs.length < 2) return
  const idx = tabs.tabs.findIndex((t) => t.id === tabs.activeId)
  const next = (idx + dir + tabs.tabs.length) % tabs.tabs.length
  tabs.activate(tabs.tabs[next].id)
}

function activateIndex(n) {
  const { getTabs } = require('./window')
  const tabs = getTabs()
  if (!tabs) return
  const tab = tabs.tabs[n]
  if (tab) tabs.activate(tab.id)
}

function handle(input) {
  const { getMainWindow } = require('./window')
  const { ACTIONS } = require('./ipc')
  const w = getMainWindow()
  const send = (cmd) => {
    if (w && !w.webContents.isDestroyed()) w.webContents.send('ui:command', cmd)
  }

  const key = (input.key || '').toLowerCase()
  const ctrl = input.control || input.meta
  const shift = input.shift
  const alt = input.alt

  if (key === 'f5') {
    shift ? ACTIONS['nav.reloadHard']() : ACTIONS['nav.reload']()
    return true
  }
  if (key === 'f11') {
    if (w) w.setFullScreen(!w.isFullScreen())
    return true
  }
  if (key === 'f12') {
    ACTIONS['page.devtools']()
    return true
  }
  if (key === 'escape') {
    send({ type: 'escape' })
    ACTIONS['nav.stop']()
    return false
  }

  if (ctrl && alt && key === 'i') {
    ACTIONS['page.devtools']()
    return true
  }

  if (alt && !ctrl) {
    if (key === 'arrowleft') {
      ACTIONS['nav.back']()
      return true
    }
    if (key === 'arrowright') {
      ACTIONS['nav.forward']()
      return true
    }
    if (key === 'home') {
      ACTIONS['nav.home']()
      return true
    }
  }

  if (!ctrl || alt) return false

  switch (key) {
    case 't':
      shift ? ACTIONS['tab.reopen']() : ACTIONS['tab.create']({})
      return true
    case 'w':
      shift ? ACTIONS['win.close']() : ACTIONS['tab.close']({})
      return true
    case 'l':
      send({ type: 'focus-address' })
      return true
    case 'r':
      shift ? ACTIONS['nav.reloadHard']() : ACTIONS['nav.reload']()
      return true
    case 'f':
      send({ type: 'open-find' })
      return true
    case 'd':
      ACTIONS['bookmark.toggle']()
      return true
    case 'b':
      if (shift) {
        ACTIONS['bookmark.toggleBar']()
        return true
      }
      return false
    case 'tab':
      nextTab(shift ? -1 : 1)
      return true
    case 'pageup':
      nextTab(-1)
      return true
    case 'pagedown':
      nextTab(1)
      return true
    case 'p':
      ACTIONS['page.print']()
      return true
    case 'i':
      if (shift) {
        ACTIONS['page.devtools']()
        return true
      }
      return false
    case '=':
    case '+':
    case 'add':
      ACTIONS['page.zoom']({ delta: 0.5 })
      return true
    case '-':
    case 'subtract':
      ACTIONS['page.zoom']({ delta: -0.5 })
      return true
    case '0':
      ACTIONS['page.zoom']({ reset: true })
      return true
    case '1':
    case '2':
    case '3':
    case '4':
    case '5':
    case '6':
    case '7':
    case '8':
      activateIndex(Number(key) - 1)
      return true
    case '9': {
      const { getTabs } = require('./window')
      const tabs = getTabs()
      if (tabs && tabs.tabs.length) tabs.activate(tabs.tabs[tabs.tabs.length - 1].id)
      return true
    }
    default:
      return false
  }
}

function attach(wc) {
  if (!wc || bound.has(wc)) return
  bound.add(wc)
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    try {
      if (handle(input)) event.preventDefault()
    } catch (e) {
      console.error('[shortcut]', e.message)
    }
  })
}

function attachShortcuts() {
  const { getMainWindow } = require('./window')
  const w = getMainWindow()
  if (w) attach(w.webContents)
}

app.on('web-contents-created', (event, wc) => attach(wc))

module.exports = { attachShortcuts, attach }
