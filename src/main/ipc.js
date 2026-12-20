const { ipcMain, Menu, clipboard } = require('electron')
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
  'win.resizeStart': (p) => win.beginResize(p && p.dir ? p.dir : 'se'),
  'win.resizeEnd': () => win.endResize(),
  'win.devtools': () => {
    const w = win.getMainWindow()
    if (w) w.webContents.toggleDevTools()
  },
  'page.find': (p) => {
    const tab = activeTab()
    if (!tab || !p) return null
    ensureFindListener(tab.view.webContents)
    return tab.view.webContents.findInPage(p.text, {
      forward: p.forward !== false,
      findNext: !!p.findNext
    })
  },
  'page.findStop': () => {
    const tab = activeTab()
    if (tab) tab.view.webContents.stopFindInPage('clearSelection')
  },
  'page.zoom': (p) => {
    const tab = activeTab()
    if (!tab) return
    const wc = tab.view.webContents
    if (p && p.reset) wc.setZoomLevel(0)
    else {
      const next = Math.max(-4, Math.min(5, wc.getZoomLevel() + (p && p.delta ? p.delta : 0)))
      wc.setZoomLevel(next)
    }
  },
  'page.devtools': () => {
    const tab = activeTab()
    if (tab) tab.view.webContents.toggleDevTools()
  },
  'page.print': () => {
    const tab = activeTab()
    if (tab) tab.view.webContents.print({})
  },
  'page.copy': (p) => {
    if (p && p.text) clipboard.writeText(p.text)
  },
  'bookmark.toggle': () => {
    const tab = activeTab()
    if (!tab) return false
    return bookmarks.toggle({ url: tab.url, title: tab.title, favicon: tab.favicon })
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
    const template = [
      { label: '重新加载', click: () => tabs.reload(p.id) },
      { label: '复制标签页', click: () => tab && tabs.create({ url: tab.url, activate: true }) },
      { label: '固定标签页', enabled: false },
      { type: 'separator' },
      {
        label: '关闭标签页',
        click: () => tabs.close(p.id)
      },
      { label: '关闭其他标签页', click: () => ACTIONS['tab.closeOthers']() }
    ]
    Menu.buildFromTemplate(template).popup({ window: w, x: Math.round(p.x), y: Math.round(p.y) })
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
    try {
      return await fn(payload || {})
    } catch (e) {
      console.error('[ipc]', name, e.message)
      return null
    }
  })

  ipcMain.on('ui:chrome-height', (event, h) => {
    win.setChromeHeight(h)
  })
}

module.exports = { registerIpc, ACTIONS }
