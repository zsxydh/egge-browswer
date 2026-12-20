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
    case 'n':
      if (shift) {
        ACTIONS['win.newIncognito']({})
        return true
      }
      return false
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

// 给「快捷键」页面用的表，和上面 handle 的真实分支一一对应
const TABLE = [
  {
    group: '标签页',
    items: [
      ['Ctrl + T', '新建标签页'],
      ['Ctrl + W', '关闭当前标签页'],
      ['Ctrl + Shift + T', '重新打开刚关掉的标签页'],
      ['Ctrl + Tab / Ctrl + PageDown', '切到下一个标签页'],
      ['Ctrl + Shift + Tab / Ctrl + PageUp', '切到上一个标签页'],
      ['Ctrl + 1 ~ 8', '跳到第 N 个标签页'],
      ['Ctrl + 9', '跳到最后一个标签页']
    ]
  },
  {
    group: '导航',
    items: [
      ['Ctrl + L', '选中地址栏'],
      ['Alt + ← / Alt + →', '后退 / 前进'],
      ['Alt + Home', '回到主页'],
      ['Ctrl + R / F5', '刷新'],
      ['Ctrl + Shift + R', '强制刷新（忽略缓存）'],
      ['Esc', '停止加载']
    ]
  },
  {
    group: '页面',
    items: [
      ['Ctrl + F', '页面内查找'],
      ['Ctrl + D', '收藏当前页'],
      ['Ctrl + Shift + B', '显示 / 隐藏书签栏'],
      ['Ctrl + + / Ctrl + -', '放大 / 缩小'],
      ['Ctrl + 0', '还原缩放'],
      ['Ctrl + P', '打印'],
      ['F12 / Ctrl + Shift + I', '开发者工具'],
      ['F11', '全屏']
    ]
  },
  {
    group: '窗口',
    items: [
      ['Ctrl + Shift + N', '打开无痕窗口'],
      ['Ctrl + Shift + W', '关闭整个窗口']
    ]
  }
]

function list() {
  return TABLE
}

module.exports = { attachShortcuts, attach, list }
