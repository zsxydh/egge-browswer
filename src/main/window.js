const { BrowserWindow, screen } = require('electron')
const path = require('path')
const debug = require('./debug')
const { TabManager } = require('./tabs')
const settings = require('./store/settings')
const bookmarks = require('./store/bookmarks')

let win = null
let tabs = null
let chromeHeight = 116
let stateTimer = null
let resizeTimer = null
let boundsTimer = null
let lastState = null

function createMainWindow(startUrl) {
  const saved = settings.getSetting('window') || {}
  let x = typeof saved.x === 'number' ? saved.x : undefined
  let y = typeof saved.y === 'number' ? saved.y : undefined
  const width = Math.max(900, saved.width || 1280)
  const height = Math.max(560, saved.height || 820)

  if (x !== undefined && y !== undefined) {
    const ok = screen.getAllDisplays().some((d) => {
      const a = d.workArea
      return x >= a.x - 60 && x <= a.x + a.width - 120 && y >= a.y - 20 && y <= a.y + a.height - 120
    })
    if (!ok) {
      x = undefined
      y = undefined
    }
  }

  win = new BrowserWindow({
    width,
    height,
    x,
    y,
    minWidth: 900,
    minHeight: 560,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    hasShadow: false,
    title: 'Eggy',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'shell.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: true
    }
  })

  win.loadURL('eggy://app/shell/index.html')

  tabs = new TabManager(win)
  tabs.changed = () => scheduleState()

  win.once('ready-to-show', () => {
    win.show()
    if (saved.maximized) win.maximize()
  })

  win.on('maximize', () => {
    layout()
    scheduleState()
  })
  win.on('unmaximize', () => {
    layout()
    scheduleState()
  })
  win.on('enter-full-screen', () => {
    layout()
    scheduleState()
  })
  win.on('leave-full-screen', () => {
    layout()
    scheduleState()
  })
  win.on('resize', () => {
    layout()
    saveBoundsDebounced()
  })
  win.on('move', saveBoundsDebounced)
  win.on('close', () => {
    if (tabs) tabs.quitting = true
    saveBounds()
    settings.flush()
  })
  win.on('closed', () => {
    win = null
    tabs = null
    lastState = null
  })

  win.webContents.on('did-finish-load', () => scheduleState())
  debug.logConsole(win.webContents, 'shell')

  const home = settings.getSetting('homepage') || 'eggy://newtab'
  tabs.create({ url: startUrl || home })
  return win
}

function getMainWindow() {
  return win && !win.isDestroyed() ? win : null
}

function getTabs() {
  return tabs
}

function openInternal(name) {
  if (!tabs) return
  const url = name === 'newtab' ? 'eggy://newtab' : 'eggy://' + name
  const exist = tabs.tabs.find((t) => t.url === url)
  if (exist) {
    tabs.activate(exist.id)
    return
  }
  tabs.create({ url, activate: true })
}

function focusMain(argv) {
  if (!win || win.isDestroyed()) {
    createMainWindow()
    return
  }
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  const urlArg = (argv || []).find((a) => /^https?:\/\//i.test(a))
  if (urlArg && tabs) tabs.create({ url: urlArg, activate: true })
}

function layout() {
  if (!win || win.isDestroyed() || !tabs) return
  const [w, h] = win.getContentSize()
  const max = win.isMaximized() || win.isFullScreen()
  const inset = max ? 0 : tabs.inset
  tabs.layout({
    x: inset,
    y: chromeHeight,
    width: Math.max(1, w - inset * 2),
    height: Math.max(1, h - chromeHeight - inset)
  })
}

function setChromeHeight(h) {
  const next = Math.max(40, Math.round(h))
  if (Math.abs(next - chromeHeight) < 1) return
  chromeHeight = next
  layout()
}

function snapshot() {
  const theme = settings.getTheme()
  return {
    tabs: tabs ? tabs.serialize() : [],
    activeId: tabs ? tabs.activeId : null,
    maximized: !!win && win.isMaximized(),
    fullscreen: !!win && win.isFullScreen(),
    inset: tabs ? tabs.inset : 8,
    radiusSupport: tabs ? tabs.radiusSupport : false,
    bookmarked: tabs ? tabs.activeBookmarked : false,
    showBookmarksBar: !!settings.getSetting('showBookmarksBar'),
    bookmarks: bookmarks.list(),
    theme
  }
}

function scheduleState() {
  if (stateTimer) return
  stateTimer = setTimeout(() => {
    stateTimer = null
    const w = getMainWindow()
    if (!w) return
    const state = snapshot()
    lastState = state
    if (!w.webContents.isDestroyed()) w.webContents.send('ui:state', state)
  }, 16)
}

function saveBoundsDebounced() {
  clearTimeout(boundsTimer)
  boundsTimer = setTimeout(saveBounds, 500)
}

function saveBounds() {
  if (!win || win.isDestroyed()) return
  const b = win.getBounds()
  settings.setWindowState({
    width: b.width,
    height: b.height,
    x: b.x,
    y: b.y,
    maximized: win.isMaximized()
  })
}

function toggleMaximize() {
  if (!win || win.isDestroyed()) return
  if (win.isMaximized()) win.unmaximize()
  else win.maximize()
}

function minimize() {
  if (win && !win.isDestroyed()) win.minimize()
}

function closeWindow() {
  if (win && !win.isDestroyed()) win.close()
}

function beginResize(dir) {
  endResize()
  if (!win || win.isDestroyed() || win.isMaximized() || win.isFullScreen()) return
  const start = win.getBounds()
  const startPt = screen.getCursorScreenPoint()
  const MIN_W = 900
  const MIN_H = 560

  resizeTimer = setInterval(() => {
    if (!win || win.isDestroyed()) {
      endResize()
      return
    }
    const pt = screen.getCursorScreenPoint()
    const dx = pt.x - startPt.x
    const dy = pt.y - startPt.y
    let { x, y, width, height } = start

    if (dir.includes('e')) width = Math.max(MIN_W, start.width + dx)
    if (dir.includes('s')) height = Math.max(MIN_H, start.height + dy)
    if (dir.includes('w')) {
      const nw = Math.max(MIN_W, start.width - dx)
      x = start.x + (start.width - nw)
      width = nw
    }
    if (dir.includes('n')) {
      const nh = Math.max(MIN_H, start.height - dy)
      y = start.y + (start.height - nh)
      height = nh
    }

    win.setBounds({ x, y, width, height }, false)
  }, 16)
}

function endResize() {
  if (resizeTimer) {
    clearInterval(resizeTimer)
    resizeTimer = null
    saveBoundsDebounced()
  }
}

module.exports = {
  createMainWindow,
  getMainWindow,
  getTabs,
  openInternal,
  focusMain,
  layout,
  setChromeHeight,
  scheduleState,
  toggleMaximize,
  minimize,
  closeWindow,
  beginResize,
  endResize
}
