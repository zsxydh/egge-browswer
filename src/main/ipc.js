const { ipcMain, clipboard } = require('electron')
const win = require('./window')
const settings = require('./store/settings')
const bookmarks = require('./store/bookmarks')
const history = require('./store/history')
const { toUrl } = require('./tabs')
const { showAppMenu } = require('./menu')

const closedStack = []

function activeTab() {
  const tabs = win.getTabs()
  return tabs ? tabs.active : null
}

function ensureFindListener(wc) {
  if (!wc || wc.__eggyFindBound) return
  wc.__eggyFindBound = true
  wc.on('found-in-page', (e, result) => {
    const w = win.getMainWindow()
    if (w && !w.webContents.isDestroyed()) {
      w.webContents.send('ui:command', {
        type: 'find-result',
        activeMatchOrdinal: result.activeMatchOrdinal,
        matches: result.matches
      })
    }
  })
}

const ACTIONS = {
  'tab.create': (p) => {
    const tabs = win.getTabs()
    if (tabs) tabs.create({ url: p && p.url ? p.url : undefined, index: p && p.index })
  },
  'tab.close': (p) => {
    const tabs = win.getTabs()
    if (!tabs) return
    const tab = tabs.find(p && p.id)
    if (tab && tab.url && !tab.url.startsWith('eggy://')) {
      closedStack.push({ url: tab.url, title: tab.title })
      if (closedStack.length > 20) closedStack.shift()
    }
    tabs.close(p && p.id)
  },
  'tab.activate': (p) => {
    const tabs = win.getTabs()
    if (tabs && p) tabs.activate(p.id)
  },
  'tab.move': (p) => {
    const tabs = win.getTabs()
    if (tabs && p) tabs.move(p.id, p.index)
  },
  'tab.duplicate': () => {
    const tab = activeTab()
    const tabs = win.getTabs()
    if (tab && tabs) tabs.create({ url: tab.url, activate: true })
  },
  'tab.reopen': () => {
    const last = closedStack.pop()
    const tabs = win.getTabs()
    if (last && tabs) tabs.create({ url: last.url, activate: true })
  },
  'tab.closeOthers': () => {
    const tabs = win.getTabs()
    if (!tabs) return
    const keep = tabs.activeId
    for (const t of [...tabs.tabs]) {
      if (t.id !== keep) tabs.close(t.id)
    }
  },
  'nav.go': (p) => {
    const tabs = win.getTabs()
    if (tabs && p) tabs.go(p.input)
  },
  'nav.back': () => {
    const tabs = win.getTabs()
    if (tabs) tabs.back()
  },
  'nav.forward': () => {
    const tabs = win.getTabs()
    if (tabs) tabs.forward()
  },
  'nav.reload': () => {
    const tabs = win.getTabs()
    if (tabs) tabs.reload(undefined, false)
  },
  'nav.reloadHard': () => {
    const tabs = win.getTabs()
    if (tabs) tabs.reload(undefined, true)
  },
  'nav.stop': () => {
    const tabs = win.getTabs()
    if (tabs) tabs.stop()
  },
  'nav.home': () => {
    const tabs = win.getTabs()
    if (tabs) tabs.go(settings.getSetting('homepage') || 'eggy://newtab')
  },
  'win.minimize': () => win.minimize(),
  'win.toggleMax': () => win.toggleMaximize(),
  'win.close': () => win.closeWindow(),
  'win.newWindow': () => win.createMainWindow(),
  'win.newIncognito': () => win.createIncognitoWindow(),
  'win.resizeStart': (p) => win.beginResize(p && p.dir ? p.dir : 'se'),
  'win.resizeEnd': () => win.endResize(),
  'win.devtools': () => {
    const w = win.getMainWindow()
    if (w) w.webContents.toggleDevTools()
  },
  'page.find': (p) => {
    const tabs = win.getTabs()
    const tab = activeTab()
    if (!tab || !p || !tabs) return null
    if (!tab.view) tabs.wake(tab)
    if (!tab.view) return null
    ensureFindListener(tab.view.webContents)
    return tab.view.webContents.findInPage(p.text, {
      forward: p.forward !== false,
      findNext: !!p.findNext
    })
  },
  'page.findStop': () => {
    const tab = activeTab()
    if (tab && tab.view) tab.view.webContents.stopFindInPage('clearSelection')
  },
  'page.zoom': (p) => {
    const tabs = win.getTabs()
    const tab = activeTab()
    if (!tab) return
    if (!tab.view && tabs) tabs.wake(tab)
    if (!tab.view) return
    const wc = tab.view.webContents
    if (p && p.reset) wc.setZoomLevel(0)
    else {
      const next = Math.max(-4, Math.min(5, wc.getZoomLevel() + (p && p.delta ? p.delta : 0)))
      wc.setZoomLevel(next)
    }
  },
  'page.devtools': () => {
    const tab = activeTab()
    if (tab && tab.view) tab.view.webContents.toggleDevTools()
  },
  'page.print': () => {
    const tab = activeTab()
    if (tab && tab.view) tab.view.webContents.print({})
  },
  'page.copy': (p) => {
    if (p && p.text) clipboard.writeText(p.text)
  },
  'bookmark.toggle': () => {
    const tab = activeTab()
    if (!tab) return false
    return bookmarks.toggle({ url: tab.url, title: tab.title, favicon: tab.favicon })
  },
  'bookmark.dialog': () => {
    const tab = activeTab()
    if (!tab) return false
    require('./dialog').openBookmark(win.getMainWindow(), {
      url: tab.url,
      title: tab.title,
      favicon: tab.favicon,
      folders: bookmarks.folders(),
      folder: bookmarks.DEFAULT_FOLDER
    })
    return true
  },
  'bookmark.save': (p) => {
    if (!p || !p.url) return false
    bookmarks.add({ url: p.url, title: p.title, favicon: p.favicon, folder: p.folder })
    win.scheduleState()
    return true
  },
  'dialog.close': () => {
    require('./dialog').closeDialog()
  },
  'bookmark.remove': (p) => {
    if (p && p.id) bookmarks.remove(p.id)
    win.scheduleState()
  },
  'bookmark.toggleBar': () => {
    const next = !settings.getSetting('showBookmarksBar')
    settings.setSettings({ showBookmarksBar: next })
    win.scheduleState()
    return next
  },
  'menu.app': (p) => {
    const w = win.getMainWindow()
    if (w && p) showAppMenu(w, p.x, p.y)
  },
  'menu.tab': (p) => {
    const tabs = win.getTabs()
    const w = win.getMainWindow()
    if (!tabs || !w || !p) return
    const tab = tabs.find(p.id)
    const items = [
      { label: '重新加载', icon: '/icon/reload' },
      { label: '复制标签页', icon: '/icon/copy' },
      { label: '固定标签页', enabled: false },
      { type: 'separator' },
      { label: '关闭标签页', accel: 'Ctrl+W', icon: '/icon/close' },
      { label: '关闭其他标签页' }
    ]
    const handlers = [
      () => tabs.reload(p.id),
      () => tab && tabs.create({ url: tab.url, activate: true }),
      null,
      null,
      () => tabs.close(p.id),
      () => ACTIONS['tab.closeOthers']()
    ]
    const box = w.getContentBounds()
    require('./menu').panel.openMenu({
      items,
      handlers,
      win: w,
      x: box.x + (p.x || 0),
      y: box.y + (p.y || 0),
      width: 208
    })
  },
  'suggest': (p) => {
    const q = (p && p.q ? p.q : '').trim()
    const out = []
    if (!q) return out
    const url = toUrl(q)
    const isUrl = url && !/^https?:\/\/.*(baidu|bing|google|sogou)\.com\/[sq]/i.test(url)
    if (isUrl) {
      out.push({ kind: 'url', title: q, sub: url })
    } else {
      out.push({ kind: 'search', title: q, sub: '搜索' })
    }
    for (const h of history.suggest(q, 6)) {
      out.push({ kind: 'history', title: h.title, sub: h.url })
    }
    return out.slice(0, 6)
  },
  'ui.openInternal': (p) => {
    if (p && p.name) win.openInternal(p.name)
  },
  'ext.popup': (p) => {
    if (!p || !p.id) return null
    const w = win.getMainWindow()
    const b = w && !w.isDestroyed() ? w.getContentBounds() : { x: 0, y: 0, width: 1200 }
    const a = (p && p.anchor) || {}
    const relX = typeof a.rx === 'number' ? a.rx : b.width - 120
    const relY = typeof a.ry === 'number' ? a.ry : 60
    const anchor = {
      x: Math.round(b.x + Math.max(0, Math.min(relX - 400, b.width - 400))),
      y: Math.round(b.y + relY)
    }
    return require('./extensions').openPopup(p.id, anchor)
  },
  'ext.toolbar': () => {
    const { getSession } = require('./session')
    return require('./extensions').toolbar(getSession())
  },
  'ui.setSearchEngine': (p) => {
    if (p && p.engine) {
      settings.setSettings({ searchEngine: p.engine })
      win.scheduleState()
    }
  }
}

function registerIpc() {
  ipcMain.handle('ui:action', async (event, name, payload) => {
    const fn = ACTIONS[name]
    if (!fn) return null
    const rec = win.recordOf(event.sender)
    try {
      return await win.withContext(rec, () => fn(payload || {}))
    } catch (e) {
      console.error('[ipc]', name, e.message)
      return null
    }
  })

  ipcMain.on('ui:chrome-height', (event, h, side) => {
    win.setChromeHeight(h, event.sender, side)
  })

  // 外壳脚本挂好监听后主动要一次状态：避免启动早期推送的状态丢失，界面空着
  ipcMain.on('ui:ready', (event) => {
    const rec = win.recordOf(event.sender)
    if (rec) {
      win.layout(rec)
      win.scheduleState(rec)
    }
  })
}

module.exports = { registerIpc, ACTIONS }
