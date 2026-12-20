const { BrowserWindow, screen } = require('electron')
const path = require('path')
const debug = require('./debug')
const { TabManager } = require('./tabs')
const settings = require('./store/settings')
const bookmarks = require('./store/bookmarks')

// 多窗口：普通窗口 + 无痕窗口各自一套标签，统一在 records 里管
const records = new Map()
let activeId = null
let seq = 0
let ctx = null // 处理某个窗口发来的 IPC 时，临时指向那个窗口

const INCOGNITO_PARTITION = 'incognito-eggy'

function current() {
  if (ctx) return ctx
  if (activeId && records.has(activeId)) return records.get(activeId)
  const first = records.values().next()
  return first.done ? null : first.value
}

function recordOf(wc) {
  for (const r of records.values()) {
    if (r.win && !r.win.isDestroyed() && r.win.webContents === wc) return r
  }
  return null
}

function getMainWindow() {
  const r = current()
  return r && !r.win.isDestroyed() ? r.win : null
}

function getTabs() {
  const r = current()
  return r ? r.tabs : null
}

function layout(r) {
  const rec = r || current()
  if (!rec || rec.win.isDestroyed() || !rec.tabs) return
  const [w, h] = rec.win.getContentSize()
  const max = rec.win.isMaximized() || rec.win.isFullScreen()
  const inset = max ? 0 : rec.tabs.inset
  // sideWidth：纵向标签栏占掉的左侧宽度，内容层要跟着右移（最大化时侧栏还在，不能归零）
  const side = Math.max(0, rec.sideWidth || 0)
  rec.tabs.layout({
    x: inset + side,
    y: rec.chromeHeight,
    width: Math.max(1, w - inset * 2 - side),
    height: Math.max(1, h - rec.chromeHeight - inset)
  })
}

function snapshot(rec) {
  const theme = settings.getTheme()
  return {
    tabs: rec.tabs ? rec.tabs.serialize() : [],
    activeId: rec.tabs ? rec.tabs.activeId : null,
    maximized: !rec.win.isDestroyed() && rec.win.isMaximized(),
    fullscreen: !rec.win.isDestroyed() && rec.win.isFullScreen(),
    inset: rec.tabs ? rec.tabs.inset : 8,
    radiusSupport: rec.tabs ? rec.tabs.radiusSupport : false,
    bookmarked: rec.tabs ? rec.tabs.activeBookmarked : false,
    showBookmarksBar: !!settings.getSetting('showBookmarksBar'),
    bookmarks: bookmarks.list(),
    incognito: !!rec.incognito,
    extensions: rec.extensions || [],
    theme
  }
}

function scheduleState(r) {
  const rec = r || current()
  if (!rec) return
  if (rec.stateTimer) return
  rec.stateTimer = setTimeout(() => {
    rec.stateTimer = null
    if (!rec.win || rec.win.isDestroyed()) return
    if (rec.win.webContents.isDestroyed()) return
    const snap = snapshot(rec)
    // 窗口标题跟着当前标签页走（无边框窗口看不到，但任务栏、Alt+Tab、任务管理器都用它）
    const active = rec.tabs ? rec.tabs.active : null
    const name = (active && (active.title || active.display)) || '新标签页'
    const title = rec.incognito ? 'Eggy 浏览器（无痕） - ' + name : 'Eggy 浏览器 - ' + name
    if (rec.win.getTitle() !== title) rec.win.setTitle(title)
    if (debug.enabled) console.log('[state] send', rec.id, 'tabs=' + snap.tabs.length, 'active=' + snap.activeId)
    rec.win.webContents.send('ui:state', snap)
  }, 16)
}

function saveBounds(rec) {
  const r = rec || current()
  if (!r || !r.win || r.win.isDestroyed() || r.incognito) return
  const b = r.win.getBounds()
  settings.setWindowState({
    width: b.width,
    height: b.height,
    x: b.x,
    y: b.y,
    maximized: r.win.isMaximized()
  })
}

function saveBoundsDebounced(rec) {
  const r = rec || current()
  if (!r) return
  clearTimeout(r.boundsTimer)
  r.boundsTimer = setTimeout(() => saveBounds(r), 500)
}

function createWindow(opts = {}) {
  const incognito = !!opts.incognito
  const saved = incognito ? {} : settings.getSetting('window') || {}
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

  const win = new BrowserWindow({
    width: incognito ? Math.min(width, 1200) : width,
    height: incognito ? Math.min(height, 800) : height,
    x: incognito ? undefined : x,
    y: incognito ? undefined : y,
    minWidth: 900,
    minHeight: 560,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    hasShadow: false,
    icon: path.join(__dirname, '..', '..', 'assets', 'brand', 'eggy.png'),
    title: incognito ? 'Eggy · 无痕' : 'Eggy',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'shell.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: true
    }
  })

  const rec = {
    id: ++seq,
    win,
    incognito,
    chromeHeight: 116,
    sideWidth: 0,
    tabs: null,
    extensions: [],
    stateTimer: null,
    boundsTimer: null,
    resizeTimer: null
  }
  records.set(rec.id, rec)
  activeId = rec.id

  win.loadURL('eggy://app/shell/index.html')

  rec.tabs = new TabManager(win, {
    partition: incognito ? INCOGNITO_PARTITION : 'persist:eggy',
    recordHistory: !incognito
  })
  rec.tabs.changed = () => scheduleState(rec)

  win.once('ready-to-show', () => {
    // 自动化测试（截图/执行 JS）时把窗口挪到屏幕外面、只 showInactive：
    // 不抢焦点也不挡人，但窗口算"可见"，WebContentsView 才能截到图
    const testing = !!(
      process.env.EGGY_SHOT ||
      process.env.EGGY_SHOT_PAGE ||
      process.env.EGGY_SHOT_MENU ||
      process.env.EGGY_EXEC_SHELL
    )
    if (testing) {
      const b = win.getBounds()
      win.setBounds({ x: -4000, y: 60, width: b.width, height: b.height })
      win.showInactive()
      return
    }
    win.show()
    if (!incognito && saved.maximized) win.maximize()
  })

  win.on('focus', () => {
    activeId = rec.id
  })
  win.on('maximize', () => {
    layout(rec)
    scheduleState(rec)
  })
  win.on('unmaximize', () => {
    layout(rec)
    scheduleState(rec)
  })
  win.on('enter-full-screen', () => {
    layout(rec)
    scheduleState(rec)
  })
  win.on('leave-full-screen', () => {
    layout(rec)
    scheduleState(rec)
  })
  win.on('resize', () => {
    layout(rec)
    saveBoundsDebounced(rec)
  })
  win.on('move', () => saveBoundsDebounced(rec))
  win.on('close', () => {
    if (rec.tabs) rec.tabs.quitting = true
    saveBounds(rec)
    settings.flush()
  })
  win.on('closed', () => {
    records.delete(rec.id)
    if (activeId === rec.id) {
      const next = records.values().next()
      activeId = next.done ? null : next.value.id
    }
  })

  win.webContents.on('did-finish-load', () => scheduleState(rec))
  debug.logConsole(win.webContents, incognito ? 'shell-incog' : 'shell')

  const home = settings.getSetting('homepage') || 'eggy://newtab'
  rec.tabs.create({ url: opts.startUrl || home })
  win.webContents.once('did-finish-load', () => {
    if (incognito) rec.extensions = []
  })
  return win
}

function createMainWindow(startUrl) {
  return createWindow({ startUrl })
}

function createIncognitoWindow(startUrl) {
  return createWindow({ incognito: true, startUrl })
}

function openInternal(name, rec) {
  const r = rec || current()
  if (!r || !r.tabs) return
  const url = 'eggy://' + (name === 'newtab' ? 'newtab' : name) + '/'
  const exist = r.tabs.tabs.find((t) => t.url === url || t.url === url.slice(0, -1))
  if (exist) {
    r.tabs.activate(exist.id)
    return
  }
  r.tabs.create({ url, activate: true })
}

// 图标换了之后让外壳和内部页重新加载一遍（相当于热刷新）
function reloadAllUi() {
  for (const rec of records.values()) {
    if (!rec || !rec.win || rec.win.isDestroyed()) continue
    try {
      rec.win.webContents.reload()
    } catch {}
    if (!rec.tabs) continue
    for (const t of rec.tabs.tabs) {
      if (t && t.view && t.url && t.url.startsWith('eggy://')) {
        try {
          t.view.webContents.reload()
        } catch {}
      }
    }
  }
}

function focusMain(argv) {
  const r = current()
  if (!r || r.win.isDestroyed()) {
    createMainWindow()
    return
  }
  if (r.win.isMinimized()) r.win.restore()
  r.win.show()
  r.win.focus()
  const urlArg = (argv || []).find((a) => /^https?:\/\//i.test(a))
  if (urlArg && r.tabs) r.tabs.create({ url: urlArg, activate: true })
}

function setChromeHeight(h, wc, side) {
  const rec = wc ? recordOf(wc) : current()
  if (!rec) return
  const next = Math.max(40, Math.round(h))
  const nextSide = typeof side === 'number' ? Math.max(0, Math.round(side)) : rec.sideWidth || 0
  if (Math.abs(next - rec.chromeHeight) < 1 && nextSide === (rec.sideWidth || 0)) return
  rec.chromeHeight = next
  rec.sideWidth = nextSide
  layout(rec)
}

function toggleMaximize(rec) {
  const r = rec || current()
  if (!r || r.win.isDestroyed()) return
  if (r.win.isMaximized()) r.win.unmaximize()
  else r.win.maximize()
}

function minimize(rec) {
  const r = rec || current()
  if (r && !r.win.isDestroyed()) r.win.minimize()
}

function closeWindow(rec) {
  const r = rec || current()
  if (r && !r.win.isDestroyed()) r.win.close()
}

function beginResize(dir, rec) {
  const r = rec || current()
  if (!r) return
  endResize(r)
  const win = r.win
  if (win.isDestroyed() || win.isMaximized() || win.isFullScreen()) return
  const start = win.getBounds()
  const startPt = screen.getCursorScreenPoint()
  const MIN_W = 900
  const MIN_H = 560

  r.resizeTimer = setInterval(() => {
    if (win.isDestroyed()) {
      endResize(r)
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

function endResize(rec) {
  const r = rec || current()
  if (r && r.resizeTimer) {
    clearInterval(r.resizeTimer)
    r.resizeTimer = null
    saveBoundsDebounced(r)
  }
}

function withContext(rec, fn) {
  ctx = rec || null
  try {
    return fn()
  } finally {
    ctx = null
  }
}

function recordCount() {
  return records.size
}

function setExtensions(list) {
  for (const r of records.values()) {
    r.extensions = list || []
    scheduleState(r)
  }
}

function allRecords() {
  return Array.from(records.values())
}

module.exports = {
  createMainWindow,
  createIncognitoWindow,
  createWindow,
  getMainWindow,
  getTabs,
  current,
  recordOf,
  openInternal,
  reloadAllUi,
  focusMain,
  layout,
  setChromeHeight,
  scheduleState,
  toggleMaximize,
  minimize,
  closeWindow,
  beginResize,
  endResize,
  withContext,
  recordCount,
  setExtensions,
  allRecords,
  INCOGNITO_PARTITION
}
