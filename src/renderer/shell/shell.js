const api = window.eggy

const el = {
  frame: document.getElementById('frame'),
  band: document.getElementById('band'),
  titlebar: document.querySelector('.titlebar'),
  tabstrip: document.getElementById('tabstrip'),
  tabs: document.getElementById('tabs'),
  tabNew: document.getElementById('tabNew'),
  addr: document.getElementById('addr'),
  addrWrap: document.getElementById('addrWrap'),
  secIcon: document.getElementById('secIcon'),
  stat: document.getElementById('stat'),
  statText: document.getElementById('statText'),
  progress: document.getElementById('progress'),
  starBtn: document.getElementById('starBtn'),
  starIcon: document.getElementById('starIcon'),
  menuBtn: document.getElementById('menuBtn'),
  reloadIcon: document.getElementById('reloadIcon'),
  maxBtn: document.querySelector('.wchip[data-win="max"]'),
  findbar: document.getElementById('findbar'),
  findInput: document.getElementById('findInput'),
  findCount: document.getElementById('findCount'),
  findPrev: document.getElementById('findPrev'),
  findNext: document.getElementById('findNext'),
  findClose: document.getElementById('findClose'),
  bookmarks: document.getElementById('bookmarksBar'),
  suggest: document.getElementById('suggest'),
  extbar: document.getElementById('extbar'),
  incoBadge: document.getElementById('incoBadge')
}

// 建议列表要贴着工具栏下沿，放进 band 里才能用 top:100%
el.band.appendChild(el.suggest)

let state = null
let copy = { loading: ['加载中…'], loadDone: '到啦' }
let addrEditing = false
let lastActiveId = null
let lastLoading = null
let suggestItems = []
let suggestIndex = -1
let suggestTimer = null
let copyTimer = null
let lastChromeH = 0
let lastSideW = -1
let drag = null
let firstStateDone = false

function kebab(s) {
  return s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())
}

function applyTheme(theme) {
  if (!theme) return
  const r = document.documentElement.style
  const c = theme.color || {}
  for (const k in c) r.setProperty('--' + kebab(k), c[k])
  const rad = theme.radius || {}
  r.setProperty('--r-window', (rad.window || 16) + 'px')
  r.setProperty('--r-tab', (rad.tab || 12) + 'px')
  r.setProperty('--r-control', (rad.control || 14) + 'px')
  r.setProperty('--r-card', (rad.card || 18) + 'px')
  r.setProperty('--pill', (rad.pill || 999) + 'px')
  const mo = theme.motion || {}
  if (mo.spring) r.setProperty('--spring', mo.spring)
  if (mo.fast) r.setProperty('--fast', mo.fast)
  if (mo.hover) r.setProperty('--hover', String(mo.hover))
  if (theme.copy) copy = theme.copy

  // 标签栏方向：纵向侧栏 / 横向顶部
  const lay = theme.layout || {}
  const vertical = lay.tabs === 'vertical'
  document.body.classList.toggle('vertical', vertical)
  r.setProperty('--side-w', (vertical ? Math.max(140, lay.sidebarWidth || 220) : 0) + 'px')
  lastSideW = -1
}

/* ---------------- 标签 ---------------- */
function bindTab(node) {
  if (node.__bound) return
  node.__bound = true

  node.addEventListener('click', (e) => {
    if (e.target.closest('.tab-close')) {
      api.action('tab.close', { id: Number(node.dataset.id) })
      return
    }
    api.action('tab.activate', { id: Number(node.dataset.id) })
  })

  node.addEventListener('auxclick', (e) => {
    if (e.button === 1) {
      e.preventDefault()
      api.action('tab.close', { id: Number(node.dataset.id) })
    }
  })

  node.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    api.action('menu.tab', { id: Number(node.dataset.id), x: e.clientX, y: e.clientY })
  })

  node.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    if (e.target.closest('.tab-close')) return
    drag = {
      id: Number(node.dataset.id),
      node,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      pointerId: e.pointerId
    }
    node.setPointerCapture(e.pointerId)
  })

  node.addEventListener('pointermove', (e) => {
    if (!drag || drag.node !== node) return
    // 纵向侧栏按 Y 轴判断顺序，横向标签栏按 X 轴
    const vertical = document.body.classList.contains('vertical')
    const pos = vertical ? e.clientY : e.clientX
    const start = vertical ? drag.startY : drag.startX
    if (!drag.moved && Math.abs(pos - start) < 5) return
    if (!drag.moved) {
      drag.moved = true
      node.classList.add('dragging')
    }
    const siblings = [...el.tabs.children].filter((n) => n.classList.contains('tab'))
    const current = siblings.indexOf(node)
    let target = current
    for (let i = 0; i < siblings.length; i++) {
      const r = siblings[i].getBoundingClientRect()
      const mid = vertical ? r.top + r.height / 2 : r.left + r.width / 2
      if (pos < mid) {
        target = i
        break
      }
      target = i
    }
    if (target !== current) {
      if (target > current) el.tabs.insertBefore(node, siblings[target].nextSibling)
      else el.tabs.insertBefore(node, siblings[target])
      api.action('tab.move', { id: drag.id, index: target })
    }
  })

  const finish = () => {
    if (!drag) return
    node.classList.remove('dragging')
    drag = null
  }
  node.addEventListener('pointerup', finish)
  node.addEventListener('pointercancel', finish)
}

function renderTabs(tabs, activeId) {
  const want = new Set(tabs.map((t) => t.id))
  for (const node of [...el.tabs.children]) {
    if (!want.has(Number(node.dataset.id))) node.remove()
  }

  tabs.forEach((t, i) => {
    let node = el.tabs.querySelector('.tab[data-id="' + t.id + '"]')
    if (!node) {
      node = document.createElement('div')
      node.className = 'tab'
      node.dataset.id = t.id
      node.innerHTML =
        '<img class="tab-fav" alt="" /><span class="tab-title"></span><button class="tab-close"><img src="/icon/close" alt="" /></button>'
      bindTab(node)
    }
    node.classList.toggle('active', t.id === activeId)
    node.classList.toggle('loading', !!t.loading)
    node.classList.toggle('zzz', !!t.sleeping)
    node.title = (t.sleeping ? '（休眠中，点一下唤醒）' : '') + (t.title || '')

    const fav = node.querySelector('.tab-fav')
    const src = t.favicon || '/icon/logo'
    if (fav.getAttribute('src') !== src) fav.setAttribute('src', src)

    const title = node.querySelector('.tab-title')
    const label = t.title || '新标签页'
    if (title.textContent !== label) title.textContent = label

    if (el.tabs.children[i] !== node) {
      el.tabs.insertBefore(node, el.tabs.children[i] || null)
    }
  })
}

/* ---------------- 地址栏 ---------------- */
const measCtx = document.createElement('canvas').getContext('2d')

// 不编辑时只露域名，栏宽跟着域名收缩；点了才滑开成整条
function prettyUrl(url) {
  if (!url) return ''
  if (url.startsWith('eggy://')) {
    const host = url.slice(7).split('/')[0]
    return host ? 'eggy://' + host : 'eggy://'
  }
  try {
    const u = new URL(url)
    return u.hostname.replace(/^www\./, '')
  } catch (e) {
    return url
  }
}

// 安全图标 14 + 收藏键 22 - 6 + 内边距 24 + 两个 8 的间距 = 70
const ADDR_CHROME = 70

function collapseWidth(text) {
  const cs = getComputedStyle(el.addr)
  measCtx.font = (cs.fontStyle || 'normal') + ' ' + (cs.fontWeight || '400') + ' ' + cs.fontSize + ' ' + cs.fontFamily
  const w = Math.ceil(measCtx.measureText(text || '').width)
  return Math.max(52, w + ADDR_CHROME + 4)
}

function expandWidth() {
  const bar = el.addrWrap.parentElement
  if (!bar) return 320
  const cs = getComputedStyle(bar)
  const gap = parseFloat(cs.columnGap || cs.gap || 6) || 6
  let used = 0
  let n = 0
  for (const c of bar.children) {
    if (c === el.addrWrap) continue
    if (c.hidden) continue
    if (getComputedStyle(c).display === 'none') continue
    if (c.classList.contains('progress')) continue
    used += c.getBoundingClientRect().width
    n += 1
  }
  const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)
  return Math.max(180, Math.round(bar.clientWidth - pad - used - gap * n))
}

function syncAddr(tab, instant) {
  if (addrEditing) {
    if (tab && tab.url && !el.addr.value) el.addr.value = tab.url
  } else {
    const text = prettyUrl(tab ? tab.url : '')
    el.addr.value = text
    el.addrWrap.classList.remove('wide')
    if (instant) el.addrWrap.style.transition = 'none'
    el.addrWrap.style.width = collapseWidth(text) + 'px'
    if (instant) {
      void el.addrWrap.offsetWidth
      el.addrWrap.style.transition = ''
    }
  }
  const url = tab ? tab.url || '' : ''
  if (!url) {
    el.secIcon.src = '/icon/plain/globe'
    return
  }
  if (url.startsWith('eggy://')) el.secIcon.src = '/icon/logo'
  else if (url.startsWith('https://')) el.secIcon.src = '/icon/plain/lock'
  else el.secIcon.src = '/icon/plain/globe'
}

el.addr.addEventListener('focus', () => {
  addrEditing = true
  const tab = state && state.tabs.find((t) => t.id === state.activeId)
  if (tab && tab.url) el.addr.value = tab.url
  el.addrWrap.classList.add('wide')
  el.addrWrap.style.width = expandWidth() + 'px'
  el.addr.select()
})

el.addr.addEventListener('blur', () => {
  addrEditing = false
  hideSuggest()
  if (state) syncAddr(state.tabs.find((t) => t.id === state.activeId))
})

el.addr.addEventListener('input', () => {
  clearTimeout(suggestTimer)
  suggestTimer = setTimeout(runSuggest, 110)
})

el.addr.addEventListener('keydown', (e) => {
  const listOpen = !el.suggest.hidden && suggestItems.length > 0
  if (e.key === 'Enter') {
    e.preventDefault()
    if (listOpen && suggestIndex >= 0) {
      const item = suggestItems[suggestIndex]
      const target = item.kind === 'search' ? item.title : item.sub
      hideSuggest()
      el.addr.blur()
      api.action('nav.go', { input: target })
      return
    }
    const v = el.addr.value.trim()
    if (v) {
      hideSuggest()
      el.addr.blur()
      api.action('nav.go', { input: v })
    }
    return
  }
  if (e.key === 'Escape') {
    hideSuggest()
    el.addr.blur()
    if (state) syncAddr(state.tabs.find((t) => t.id === state.activeId))
    return
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!listOpen) {
      runSuggest()
      return
    }
    e.preventDefault()
    const dir = e.key === 'ArrowDown' ? 1 : -1
    suggestIndex = (suggestIndex + dir + suggestItems.length) % suggestItems.length
    highlightSuggest()
  }
})

/* ---------------- 建议 ---------------- */
async function runSuggest() {
  const q = el.addr.value.trim()
  if (!q) {
    hideSuggest()
    return
  }
  const items = (await api.action('suggest', { q })) || []
  suggestItems = items
  suggestIndex = items.length ? 0 : -1
  renderSuggest()
}

function renderSuggest() {
  el.suggest.innerHTML = ''
  for (let i = 0; i < suggestItems.length; i++) {
    const item = suggestItems[i]
    const row = document.createElement('div')
    row.className = 'sg' + (i === suggestIndex ? ' sel' : '')
    row.dataset.index = i
    const icon =
      item.kind === 'search'
        ? '/icon/plain/search'
        : item.kind === 'history'
          ? '/icon/plain/history'
          : '/icon/plain/globe'
    row.innerHTML = '<img src="' + icon + '" alt="" /><span class="t"></span><span class="s"></span>'
    row.querySelector('.t').textContent = item.title || ''
    row.querySelector('.s').textContent = item.sub || ''
    row.addEventListener('mousedown', (e) => {
      e.preventDefault()
      const target = item.kind === 'search' ? item.title : item.sub
      hideSuggest()
      el.addr.blur()
      api.action('nav.go', { input: target })
    })
    el.suggest.appendChild(row)
  }
  if (suggestItems.length) {
    el.suggest.hidden = false
    syncChrome()
  } else {
    hideSuggest()
  }
}

function highlightSuggest() {
  const rows = [...el.suggest.children]
  rows.forEach((r, i) => r.classList.toggle('sel', i === suggestIndex))
  const cur = rows[suggestIndex]
  if (cur) cur.scrollIntoView({ block: 'nearest' })
}

function hideSuggest() {
  if (el.suggest.hidden) return
  el.suggest.hidden = true
  suggestItems = []
  suggestIndex = -1
  syncChrome()
}

/* ---------------- 加载状态 ---------------- */
function startCopyRotate() {
  stopCopyRotate()
  const list = (copy.loading && copy.loading.length ? copy.loading : ['加载中…']).slice()
  let i = Math.floor(Math.random() * list.length)
  el.statText.textContent = list[i]
  copyTimer = setInterval(() => {
    i = (i + 1) % list.length
    el.statText.textContent = list[i]
  }, 1600)
}

function stopCopyRotate() {
  if (copyTimer) {
    clearInterval(copyTimer)
    copyTimer = null
  }
}

function setLoading(loading) {
  if (lastLoading === loading) return
  const wasLoading = lastLoading
  lastLoading = loading
  el.progress.classList.toggle('on', !!loading)
  el.reloadIcon.src = loading ? '/icon/stop' : '/icon/reload'
  if (loading) {
    el.stat.hidden = false
    startCopyRotate()
  } else {
    stopCopyRotate()
    if (wasLoading) {
      el.stat.hidden = false
      el.statText.textContent = copy.loadDone || '到啦'
      setTimeout(() => {
        if (!lastLoading) {
          el.stat.hidden = true
          el.statText.textContent = ''
        }
      }, 900)
    } else {
      el.stat.hidden = true
    }
  }
}

/* ---------------- 书签栏 ---------------- */
function renderBookmarks(list) {
  const show = !!(state && state.showBookmarksBar)
  el.bookmarks.hidden = !show
  if (!show) return
  el.bookmarks.innerHTML = ''
  if (!list || !list.length) {
    const d = document.createElement('div')
    d.className = 'bm-empty'
    d.textContent = '按 Ctrl+D 收个书签'
    el.bookmarks.appendChild(d)
    return
  }
  for (const b of list) {
    const chip = document.createElement('div')
    chip.className = 'bm'
    chip.title = b.url
    const fav = document.createElement('img')
    fav.src = b.favicon || '/icon/plain/bookmark'
    const label = document.createElement('span')
    label.textContent = b.title || b.url
    chip.appendChild(fav)
    chip.appendChild(label)
    chip.addEventListener('click', () => api.action('nav.go', { input: b.url }))
    el.bookmarks.appendChild(chip)
  }
}

/* ---------------- 高度同步 ---------------- */
function syncChrome() {
  const bandH = Math.ceil(el.band.getBoundingClientRect().height)
  const sgH = el.suggest.hidden ? 0 : Math.ceil(el.suggest.getBoundingClientRect().height)
  const h = bandH + sgH
  const inset = state ? state.inset || 0 : 8
  // 纵向侧栏占掉的宽度要告诉主进程，内容层要右移这么多
  const vertical = document.body.classList.contains('vertical')
  const sideW = vertical ? Math.round(el.tabstrip.getBoundingClientRect().width) || 0 : 0
  document.documentElement.style.setProperty('--chrome-h', h + 'px')
  document.documentElement.style.setProperty('--inset', inset + 'px')
  document.documentElement.style.setProperty('--side-w', sideW + 'px')
  if (h !== lastChromeH || sideW !== lastSideW) {
    lastChromeH = h
    lastSideW = sideW
    api.chromeHeight(h, sideW)
  }
}

/* ---------------- 无痕标记 + 扩展图标 ---------------- */
function renderIncognito(on) {
  document.body.classList.toggle('incognito', !!on)
  el.incoBadge.hidden = !on
}

function renderExtensions(list) {
  const box = el.extbar
  const items = list || []
  if (!items.length) {
    if (!box.hidden) {
      box.hidden = true
      box.innerHTML = ''
    }
    return
  }
  box.hidden = false
  const sig = items.map((x) => x.id + x.icon).join('|')
  if (box.__sig === sig) return
  box.__sig = sig
  box.innerHTML = ''
  for (const x of items) {
    const btn = document.createElement('button')
    btn.className = 'ebtn'
    btn.title = x.title || x.name
    const img = document.createElement('img')
    img.src = x.icon || '/icon/plain/extension'
    img.alt = ''
    btn.appendChild(img)
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation()
      if (!x.popup) {
        api.action('ui.openInternal', { name: 'extensions' })
        return
      }
      const r = btn.getBoundingClientRect()
      api.action('ext.popup', { id: x.id, anchor: { rx: r.left, ry: r.bottom + 6 } })
    })
    box.appendChild(btn)
  }
}

/* ---------------- 状态 ---------------- */
// 窗口按钮是矢量线稿（图标包里没有彩色的最大化/还原），按状态换图形
function setMaxGlyph(maxed) {
  const want = maxed ? 'restore' : 'max'
  if (el.maxBtn.dataset.state === want) return
  el.maxBtn.dataset.state = want
  el.maxBtn.title = maxed ? '还原' : '最大化'
  el.maxBtn.innerHTML = maxed
    ? '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.3" y="5.7" width="6.6" height="6.6" rx="1.7"/><path d="M6.5 5.7V4.6a1.4 1.4 0 0 1 1.4-1.4h3.6a1.4 1.4 0 0 1 1.4 1.4v3.6a1.4 1.4 0 0 1-1.4 1.4H10.4"/></svg>'
    : '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="4.3" y="4.3" width="7.4" height="7.4" rx="1.8"/></svg>'
}

api.onState((s) => {
  state = s
  applyTheme(s.theme)
  document.body.classList.toggle('maximized', !!s.maximized)
  el.maxBtn && setMaxGlyph(s.maximized)
  el.starIcon.src = s.bookmarked ? '/icon/star-filled' : '/icon/star'
  if (el.starBtn) el.starBtn.classList.toggle('on', !!s.bookmarked)

  renderTabs(s.tabs, s.activeId)

  const active = s.tabs.find((t) => t.id === s.activeId)
  if (active) {
    if (lastActiveId !== active.id) {
      addrEditing = false
      hideSuggest()
      closeFindIfOpen()
    }
    // 第一次拿状态时直接落位，不要从默认宽度滑一下
    syncAddr(active, !firstStateDone)
    firstStateDone = true
    setLoading(!!active.loading)
    const back = document.querySelector('[data-nav="back"]')
    const fwd = document.querySelector('[data-nav="forward"]')
    back.disabled = !active.canGoBack
    fwd.disabled = !active.canGoForward
  }

  lastActiveId = s.activeId
  renderBookmarks(s.bookmarks)
  renderIncognito(s.incognito)
  renderExtensions(s.extensions)
  syncChrome()
})

/* ---------------- 命令 ---------------- */
api.onCommand((cmd) => {
  if (!cmd || !cmd.type) return
  if (cmd.type === 'focus-address') {
    el.addr.focus()
    el.addr.select()
  } else if (cmd.type === 'open-find') {
    openFind()
  } else if (cmd.type === 'escape') {
    hideSuggest()
    if (!el.findbar.hidden) closeFind()
  } else if (cmd.type === 'find-result') {
    el.findCount.textContent = cmd.matches ? cmd.activeMatchOrdinal + '/' + cmd.matches : '0/0'
  }
})

/* ---------------- 工具栏交互 ---------------- */
document.querySelectorAll('[data-nav]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const act = btn.dataset.nav
    if (act === 'back') api.action('nav.back')
    else if (act === 'forward') api.action('nav.forward')
    else if (act === 'reload') {
      if (lastLoading) api.action('nav.stop')
      else api.action('nav.reload')
    } else if (act === 'home') api.action('nav.home')
  })
})

el.tabNew.addEventListener('click', () => api.action('tab.create', {}))

el.starBtn.addEventListener('click', async () => {
  await api.action('bookmark.dialog')
})

el.menuBtn.addEventListener('click', () => {
  const r = el.menuBtn.getBoundingClientRect()
  api.action('menu.app', { x: r.left, y: r.bottom + 4 })
})

document.querySelectorAll('[data-win]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const which = btn.dataset.win
    if (which === 'min') api.action('win.minimize')
    else if (which === 'max') api.action('win.toggleMax')
    else if (which === 'close') api.action('win.close')
  })
})

/* ---------------- 查找 ---------------- */
function openFind() {
  el.findbar.hidden = false
  el.findInput.focus()
  el.findInput.select()
  syncChrome()
}

function closeFind() {
  if (el.findbar.hidden) return
  el.findbar.hidden = true
  el.findCount.textContent = ''
  api.action('page.findStop')
  syncChrome()
}

function closeFindIfOpen() {
  if (!el.findbar.hidden) closeFind()
}

el.findInput.addEventListener('input', () => {
  const v = el.findInput.value
  el.findCount.textContent = ''
  if (!v) {
    api.action('page.findStop')
    return
  }
  api.action('page.find', { text: v, forward: true, findNext: false })
})

el.findInput.addEventListener('keydown', (e) => {
  const v = el.findInput.value
  if (e.key === 'Enter') {
    e.preventDefault()
    if (v) api.action('page.find', { text: v, forward: !e.shiftKey, findNext: true })
  } else if (e.key === 'Escape') {
    e.preventDefault()
    closeFind()
  }
})

el.findNext.addEventListener('click', () => {
  const v = el.findInput.value
  if (v) api.action('page.find', { text: v, forward: true, findNext: true })
})

el.findPrev.addEventListener('click', () => {
  const v = el.findInput.value
  if (v) api.action('page.find', { text: v, forward: false, findNext: true })
})

el.findClose.addEventListener('click', closeFind)

/* ---------------- 缩放热区 ---------------- */
document.querySelectorAll('.rz').forEach((h) => {
  h.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    api.action('win.resizeStart', { dir: h.dataset.dir })
  })
})

window.addEventListener('pointerup', () => api.action('win.resizeEnd'))
window.addEventListener('blur', () => api.action('win.resizeEnd'))

/* ---------------- 尺寸观察 ---------------- */
if (window.ResizeObserver) {
  new ResizeObserver(() => syncChrome()).observe(el.band)
}

window.addEventListener('resize', () => {
  syncChrome()
  // 编辑中窗口变了，地址栏宽度跟着重算
  if (addrEditing) el.addrWrap.style.width = expandWidth() + 'px'
})

/* ---------------- 告诉主进程：监听都挂好了，可以推状态了 ---------------- */
if (api && typeof api.ready === 'function') api.ready()
