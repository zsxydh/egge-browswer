const { BrowserWindow, ipcMain, screen } = require('electron')
const path = require('path')
const debug = require('./debug')

// 自绘菜单面板：不用系统原生菜单，全部走这个透明小窗
const ROW_H = 30
const SEP_H = 9
const PAD_V = 12
const PANEL_W = 236
// 卡片四周留出的透明边距：阴影和圆角都在这个范围里画，窗口本身不留硬边
const PAD = 14

let panel = null
let handlers = null
let items = null

function estimateHeight(list) {
  let h = PAD_V
  for (const it of list) h += it.type === 'separator' ? SEP_H : ROW_H
  return Math.max(56, Math.round(h))
}

function isOpen() {
  return !!(panel && !panel.isDestroyed() && panel.isVisible())
}

function closePanel() {
  handlers = null
  items = null
  if (panel && !panel.isDestroyed()) panel.close()
  panel = null
}

function clampToWorkArea(x, y, w, h, win) {
  let box = null
  try {
    box = win && !win.isDestroyed() ? win.getContentBounds() : null
  } catch {}
  if (box) {
    // 先夹在父窗口内容区里，超出就贴着边
    if (x + w > box.x + box.width) x = box.x + box.width - w - 4
    if (y + h > box.y + box.height) y = box.y + box.height - h - 4
    if (x < box.x + 4) x = box.x + 4
    if (y < box.y + 4) y = box.y + 4
  }
  const area = screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) }).workArea
  if (x + w > area.x + area.width) x = area.x + area.width - w
  if (y + h > area.y + area.height) y = area.y + area.height - h
  if (x < area.x) x = area.x
  if (y < area.y) y = area.y
  return { x: Math.round(x), y: Math.round(y) }
}

function openMenu(opts) {
  const list = (opts && opts.items) || []
  if (!list.length) return null
  closePanel()

  const win = opts.win && !opts.win.isDestroyed() ? opts.win : null
  const width = opts.width || PANEL_W
  const height = estimateHeight(list)
  // 窗口是「卡片 + 一圈透明边」，所以整体尺寸和位置都要往外撑 PAD
  const winW = width + PAD * 2
  const winH = height + PAD * 2
  const at = clampToWorkArea((opts.x || 0) - PAD, (opts.y || 0) - PAD, winW, winH, win)

  items = list
  handlers = opts.handlers || []

  panel = new BrowserWindow({
    width: winW,
    height: winH,
    x: at.x,
    y: at.y,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    roundedCorners: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    parent: win || undefined,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'panel.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  })

  panel.loadURL('eggy://app/panel/panel.html')
  if (debug.enabled) console.log('[panel] open', list.length, 'items at', at.x, at.y, width + 'x' + height)
  panel.webContents.once('did-finish-load', () => {
    if (!panel || panel.isDestroyed()) return
    panel.webContents.send('panel:items', { items, width })
    panel.show()
    panel.focus()
    panel.webContents.focus()
    if (debug.enabled) console.log('[panel] shown, visible=' + panel.isVisible())
  })
  panel.webContents.on('did-fail-load', (e, code, desc, url) => {
    console.error('[panel] load failed', code, desc, url)
  })
  panel.on('blur', () => {
    if (debug.enabled) console.log('[panel] blur → close')
    if (panel && !panel.isDestroyed()) closePanel()
  })
  panel.on('closed', () => {
    panel = null
    handlers = null
    items = null
  })
  return panel
}

let wired = false

function register() {
  if (wired) return
  wired = true

  ipcMain.on('panel:pick', (event, payload) => {
    if (!panel || panel.isDestroyed() || event.sender !== panel.webContents) return
    const index = payload && typeof payload.index === 'number' ? payload.index : -1
    const fn = handlers && handlers[index]
    const item = items && items[index]
    closePanel()
    if (typeof fn === 'function') {
      try {
        fn(item)
      } catch (e) {
        console.error('[panel] handler', e.message)
      }
    }
  })

  ipcMain.on('panel:close', (event) => {
    if (panel && !panel.isDestroyed() && event.sender === panel.webContents) closePanel()
  })

  ipcMain.on('panel:resize', (event, payload) => {
    if (!panel || panel.isDestroyed() || event.sender !== panel.webContents) return
    const h = Math.max(40, Math.round((payload && payload.height) || 0) + PAD_V) + PAD * 2
    const b = panel.getBounds()
    if (Math.abs(b.height - h) > 2) panel.setBounds({ x: b.x, y: b.y, width: b.width, height: h })
  })
}

module.exports = { openMenu, closePanel, isOpen, register }
