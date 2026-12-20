const { WebContentsView } = require('electron')
const { getSession, PERSIST } = require('./session')
const history = require('./store/history')
const bookmarks = require('./store/bookmarks')
const { getTheme, getSetting } = require('./store/settings')
const { buildPageContextMenu } = require('./menu')
const debug = require('./debug')

let seq = 0

function displayUrl(url) {
  if (!url) return ''
  if (url === 'eggy://newtab' || url === 'eggy://app/pages/newtab.html') return 'eggy://newtab'
  const internal = /^eggy:\/\/([^/?#]+)\/?$/.exec(url)
  if (internal) return 'eggy://' + internal[1]
  const paged = /^eggy:\/\/app\/pages\/([^/?#]+?)(\.html)?([?#].*)?$/.exec(url)
  if (paged) return 'eggy://' + paged[1]
  return url
}

function looksLikeUrl(input) {
  const s = input.trim()
  if (!s) return false
  if (/^(eggy|https?|file|ftp|about|chrome|devtools):/i.test(s)) return true
  if (/\s/.test(s)) return false
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(s)) return true
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?([/?#].*)?$/.test(s)) return true
  return false
}

function toUrl(input) {
  const s = input.trim()
  if (!s) return null
  if (looksLikeUrl(s)) {
    if (/^(eggy|https?|file|ftp|about|chrome|devtools):/i.test(s)) return s
    return 'http://' + s
  }
  const theme = getTheme()
  const engineKey = getSetting('searchEngine') || (theme.search && theme.search.engine) || 'baidu'
  const tpl = (theme.search && theme.search.engines && theme.search.engines[engineKey]) || 'https://www.baidu.com/s?wd=%s'
  return tpl.replace('%s', encodeURIComponent(s))
}

class TabManager {
  constructor(win, opts = {}) {
    this.win = win
    this.partition = opts.partition || PERSIST
    this.recordHistory = opts.recordHistory !== false
    this.tabs = []
    this.activeId = null
    this.bounds = { x: 8, y: 116, width: 1000, height: 700 }
    this.changed = () => {}
    this.quitting = false
    this.radiusSupport = typeof WebContentsView.prototype.setBorderRadius === 'function'
    this.inset = this.radiusSupport ? 4 : 8
    // 标签休眠：非活动标签待够时间就卸掉 WebContentsView，只留元数据，切回来再重建
    this.sleepTimer = setInterval(() => this.reap(), 20000)
    if (this.sleepTimer.unref) this.sleepTimer.unref()
  }

  newView() {
    const view = new WebContentsView({
      webPreferences: {
        partition: this.partition,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        spellcheck: true
      }
    })
    try {
      view.setBackgroundColor('#FFFDF5')
    } catch {}
    if (this.radiusSupport) {
      try {
        view.setBorderRadius(this.inset ? 12 : 0)
      } catch {}
    }
    return view
  }

  sleepPolicy() {
    if (process.env.EGGY_SLEEP_MIN) {
      const m = Number(process.env.EGGY_SLEEP_MIN)
      if (Number.isFinite(m)) return m // 调试用：直接指定分钟数
    }
    if (getSetting('sleepTabs') === false) return 0
    const n = Number(getSetting('sleepMinutes'))
    if (!Number.isFinite(n) || n < 0) return 5
    return n // 0 = 永不休眠
  }

  find(id) {
    const target = id === undefined || id === null ? this.activeId : id
    return this.tabs.find((t) => t.id === target) || null
  }

  get active() {
    return this.find(this.activeId)
  }

  create(opts = {}) {
    const url = opts.url || 'eggy://newtab'
    const view = this.newView()

    const tab = {
      id: ++seq,
      view,
      title: '新标签页',
      url,
      display: displayUrl(url),
      favicon: null,
      loading: false,
      canGoBack: false,
      canGoForward: false,
      isInternal: url.startsWith('eggy://'),
      error: null,
      hibernated: false,
      scrollY: 0,
      lastActiveAt: Date.now()
    }

    this.tabs.push(tab)
    this.bind(tab)

    const index = typeof opts.index === 'number' ? opts.index : this.tabs.length - 1
    if (opts.activate !== false) {
      if (index !== this.tabs.length - 1) {
        this.tabs.splice(this.tabs.length - 1, 1)
        this.tabs.splice(Math.max(0, Math.min(index, this.tabs.length)), 0, tab)
      }
      this.activate(tab.id)
    }

    tab.view.webContents.loadURL(url).catch((e) => {
      console.error('[tab] loadURL failed', url, e && e.message)
    })
    this.changed()
    return tab
  }

  activate(id) {
    const tab = this.find(id)
    if (!tab) return
    if (tab.hibernated) this.wake(tab)
    const prev = this.active
    if (prev && prev.id !== tab.id && prev.view) {
      try {
        this.win.contentView.removeChildView(prev.view)
      } catch {}
    }
    this.activeId = tab.id
    tab.lastActiveAt = Date.now()
    try {
      if (tab.view) this.win.contentView.addChildView(tab.view)
    } catch {}
    try {
      if (tab.view) tab.view.setBounds(this.bounds)
    } catch {}
    try {
      if (tab.view) tab.view.webContents.focus()
    } catch {}
    this.changed()
  }

  close(id) {
    const target = id === undefined || id === null ? this.activeId : id
    const idx = this.tabs.findIndex((t) => t.id === target)
    if (idx < 0) return
    const tab = this.tabs[idx]
    if (tab.view) {
      try {
        this.win.contentView.removeChildView(tab.view)
      } catch {}
      try {
        tab.view.webContents.close()
      } catch {}
    }
    tab.view = null
    this.tabs.splice(idx, 1)

    if (this.activeId === tab.id) {
      this.activeId = null
      const next = this.tabs[idx] || this.tabs[idx - 1]
      if (next) this.activate(next.id)
    }

    if (this.tabs.length === 0 && !this.quitting) {
      this.create({})
      return
    }
    this.changed()
  }

  move(id, toIndex) {
    const from = this.tabs.findIndex((t) => t.id === id)
    if (from < 0) return
    const [tab] = this.tabs.splice(from, 1)
    const idx = Math.max(0, Math.min(toIndex, this.tabs.length))
    this.tabs.splice(idx, 0, tab)
    this.changed()
  }

  layout(bounds) {
    this.bounds = bounds
    const tab = this.active
    if (tab && tab.view) {
      try {
        tab.view.setBounds(bounds)
      } catch {}
    }
  }

  go(input, tabId) {
    const tab = this.find(tabId)
    if (!tab) return
    const url = toUrl(input)
    if (!url) return
    tab.error = null
    if (tab.hibernated) {
      tab.url = url
      tab.display = displayUrl(url)
      this.wake(tab, url)
      return
    }
    tab.view.webContents.loadURL(url).catch((e) => {
      console.error('[tab] loadURL failed', url, e && e.message)
    })
  }

  back(tabId) {
    const tab = this.find(tabId)
    if (!tab || (!tab.view && !tab.hibernated)) return
    if (tab.hibernated) return this.wake(tab)
    tab.view.webContents.navigationHistory.goBack()
  }

  forward(tabId) {
    const tab = this.find(tabId)
    if (!tab || (!tab.view && !tab.hibernated)) return
    if (tab.hibernated) return this.wake(tab)
    tab.view.webContents.navigationHistory.goForward()
  }

  reload(tabId, ignoreCache = false) {
    const tab = this.find(tabId)
    if (!tab) return
    if (tab.hibernated) return this.wake(tab)
    if (!tab.view) return
    if (ignoreCache) tab.view.webContents.reloadIgnoringCache()
    else tab.view.webContents.reload()
  }

  stop(tabId) {
    const tab = this.find(tabId)
    if (tab && tab.view) tab.view.webContents.stop()
  }

  // 唤醒：重建 WebContentsView 并回到原地址（顺带还原滚动位置）
  wake(tab, url) {
    if (!tab) return
    const target = url || tab.url
    tab.hibernated = false
    tab.loading = true
    tab.lastActiveAt = Date.now()
    tab.view = this.newView()
    this.bind(tab)
    const y = Math.round(tab.scrollY || 0)
    tab.scrollY = 0
    if (y > 0) {
      tab.view.webContents.once('did-finish-load', () => {
        const v = tab.view
        if (!v) return
        v.webContents.executeJavaScript('window.scrollTo(0,' + y + ')').catch(() => {})
      })
    }
    tab.view.webContents.loadURL(target).catch((e) => {
      console.error('[tab] wake failed', target, e && e.message)
    })
    if (tab.id === this.activeId) {
      try {
        this.win.contentView.addChildView(tab.view)
      } catch {}
      try {
        tab.view.setBounds(this.bounds)
      } catch {}
    }
    console.log('[sleep] woke', tab.id, target)
    this.changed()
  }

  // 休眠：卸掉视图释放整个渲染进程，只留 url/标题/图标/滚动位置
  async discard(tab) {
    if (!tab || tab.hibernated || !tab.view) return false
    if (tab.id === this.activeId) return false
    const wc = tab.view.webContents
    try {
      if (typeof wc.isCurrentlyAudible === 'function' && wc.isCurrentlyAudible()) return false
    } catch {}
    if (tab.loading) return false
    let y = 0
    try {
      y = await wc.executeJavaScript('window.scrollY')
    } catch {}
    const url = (() => {
      try {
        return wc.getURL() || tab.url
      } catch {
        return tab.url
      }
    })()
    tab.url = url
    tab.display = displayUrl(url)
    tab.scrollY = Number(y) || 0
    try {
      this.win.contentView.removeChildView(tab.view)
    } catch {}
    try {
      wc.close()
    } catch {}
    tab.view = null
    tab.hibernated = true
    tab.loading = false
    tab.canGoBack = false
    tab.canGoForward = false
    console.log('[sleep]', tab.id, url)
    this.changed()
    return true
  }

  reap() {
    const mins = this.sleepPolicy()
    if (!mins) return
    const limit = mins * 60 * 1000
    const now = Date.now()
    for (const tab of [...this.tabs]) {
      if (tab.id === this.activeId || tab.hibernated || !tab.view) continue
      if (!tab.url || tab.url.startsWith('eggy://')) continue
      if (now - (tab.lastActiveAt || 0) < limit) continue
      this.discard(tab).catch(() => {})
    }
  }

  updateNav(tab) {
    if (!tab || !tab.view) {
      if (tab) {
        tab.canGoBack = false
        tab.canGoForward = false
      }
      return
    }
    const wc = tab.view.webContents
    const nh = wc.navigationHistory
    try {
      tab.canGoBack = nh && typeof nh.canGoBack === 'function' ? nh.canGoBack() : wc.canGoBack()
      tab.canGoForward = nh && typeof nh.canGoForward === 'function' ? nh.canGoForward() : wc.canGoForward()
    } catch {
      tab.canGoBack = false
      tab.canGoForward = false
    }
  }

  bind(tab) {
    const wc = tab.view.webContents

    wc.on('page-title-updated', (e, title) => {
      tab.title = title || displayUrl(tab.url)
      if (this.recordHistory) history.updateTitle(tab.url, tab.title)
      this.changed()
    })

    wc.on('page-favicon-updated', (e, favicons) => {
      if (favicons && favicons.length) {
        tab.favicon = favicons[0]
        this.changed()
      }
    })

    wc.on('did-start-loading', () => {
      tab.loading = true
      this.changed()
    })

    wc.on('did-stop-loading', () => {
      tab.loading = false
      this.updateNav(tab)
      this.changed()
    })

    wc.on('did-navigate', (e, url) => {
      tab.url = url
      if (!/\/pages\/error\.html/.test(url)) {
        tab.display = displayUrl(url)
        tab.favicon = null
      }
      tab.isInternal = url.startsWith('eggy://')
      this.updateNav(tab)
      if (this.recordHistory && /^https?:/i.test(url)) history.add(url, tab.title)
      this.changed()
    })

    wc.on('did-navigate-in-page', (e, url, isMainFrame) => {
      if (!isMainFrame) return
      tab.url = url
      tab.display = displayUrl(url)
      if (this.recordHistory && /^https?:/i.test(url)) history.add(url, tab.title)
      this.updateNav(tab)
      this.changed()
    })

    wc.on('did-fail-load', (e, code, desc, url, isMainFrame) => {
      if (!isMainFrame) return
      if (code === -3) return
      if (url.startsWith('eggy://')) return
      tab.error = { code, desc, url }
      tab.display = url
      const target = `eggy://error/?url=${encodeURIComponent(url)}&code=${code}&desc=${encodeURIComponent(desc || '')}`
      if (tab.view) tab.view.webContents.loadURL(target).catch(() => {})
      this.changed()
    })

    wc.on('render-process-gone', () => {
      tab.error = { code: -1, desc: 'render-process-gone', url: tab.url }
      const target = `eggy://error/?url=${encodeURIComponent(tab.url)}&code=-1&desc=页面崩溃了`
      if (tab.view) tab.view.webContents.loadURL(target).catch(() => {})
      this.changed()
    })

    wc.on('context-menu', (e, params) => {
      buildPageContextMenu(tab, params)
    })

    wc.setWindowOpenHandler(({ url }) => {
      if (/^(https?|eggy):/i.test(url)) {
        this.create({ url, activate: true })
      }
      return { action: 'deny' }
    })

    debug.logConsole(wc, 'tab' + tab.id)

    wc.on('enter-html-full-screen', () => {
      this.win.setFullScreen(true)
    })
    wc.on('leave-html-full-screen', () => {
      this.win.setFullScreen(false)
    })
  }

  serialize() {
    return this.tabs.map((t) => ({
      id: t.id,
      title: t.title,
      url: t.url,
      display: t.display,
      favicon: t.isInternal ? '/icon/logo' : t.favicon,
      loading: t.loading,
      canGoBack: t.canGoBack,
      canGoForward: t.canGoForward,
      sleeping: !!t.hibernated,
      isActive: t.id === this.activeId
    }))
  }

  get activeBookmarked() {
    const tab = this.active
    if (!tab) return false
    return bookmarks.has(tab.url)
  }
}

module.exports = { TabManager, toUrl, looksLikeUrl, displayUrl }
