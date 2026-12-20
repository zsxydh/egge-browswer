const { Menu, clipboard, shell, dialog, app } = require('electron')

function getWindowModule() {
  return require('./window')
}

function buildPageContextMenu(tab, params) {
  const template = []
  const { getTabs } = getWindowModule()

  const add = (item) => template.push(item)
  const sep = () => {
    if (template.length && template[template.length - 1].type !== 'separator') {
      template.push({ type: 'separator' })
    }
  }

  if (params.linkURL) {
    add({
      label: '在新标签页打开链接',
      click: () => {
        const tabs = getTabs()
        if (tabs) tabs.create({ url: params.linkURL, activate: true })
      }
    })
    add({
      label: '复制链接地址',
      click: () => clipboard.writeText(params.linkURL)
    })
    sep()
  }

  if (params.mediaType === 'image' && params.srcURL) {
    add({
      label: '图片另存为…',
      click: () => {
        tab.view.webContents.downloadURL(params.srcURL)
      }
    })
    add({
      label: '复制图片地址',
      click: () => clipboard.writeText(params.srcURL)
    })
    add({
      label: '在新标签页打开图片',
      click: () => {
        const tabs = getTabs()
        if (tabs) tabs.create({ url: params.srcURL, activate: true })
      }
    })
    sep()
  }

  if (params.isEditable) {
    add({ label: '撤销', role: 'undo', enabled: params.editFlags.canUndo })
    add({ label: '重做', role: 'redo', enabled: params.editFlags.canRedo })
    sep()
    add({ label: '剪切', role: 'cut', enabled: params.editFlags.canCut })
    add({ label: '复制', role: 'copy', enabled: params.editFlags.canCopy })
    add({ label: '粘贴', role: 'paste', enabled: params.editFlags.canPaste })
    add({ label: '全选', role: 'selectAll', enabled: params.editFlags.canSelectAll })
    sep()
  } else if (params.selectionText && params.selectionText.trim()) {
    const text = params.selectionText.trim()
    add({ label: '复制', role: 'copy' })
    add({
      label: `搜索「${text.length > 12 ? text.slice(0, 12) + '…' : text}」`,
      click: () => {
        const tabs = getTabs()
        if (tabs) {
          const { toUrl } = require('./tabs')
          tabs.create({ url: toUrl(text), activate: true })
        }
      }
    })
    sep()
  }

  add({
    label: '后退',
    enabled: tab.canGoBack,
    click: () => tab.view.webContents.navigationHistory.goBack()
  })
  add({
    label: '前进',
    enabled: tab.canGoForward,
    click: () => tab.view.webContents.navigationHistory.goForward()
  })
  add({ label: '刷新', click: () => tab.view.webContents.reload() })
  sep()
  add({ label: '页面另存为…', click: () => tab.view.webContents.downloadURL(tab.url) })
  add({ label: '打印…', click: () => tab.view.webContents.print({}) })
  sep()
  add({ label: '检查元素', click: () => tab.view.webContents.inspectElement(params.x, params.y) })

  return Menu.buildFromTemplate(template)
}

function showAppMenu(win, x, y) {
  const { getTabs, openInternal } = getWindowModule()
  const tabs = getTabs()

  const template = [
    {
      label: '新建标签页',
      accelerator: 'CmdOrCtrl+T',
      click: () => tabs && tabs.create({})
    },
    {
      label: '新建无痕窗口',
      accelerator: 'CmdOrCtrl+Shift+N',
      click: () => getWindowModule().createIncognitoWindow()
    },
    { type: 'separator' },
    { label: '历史记录', click: () => openInternal('history') },
    { label: '书签', click: () => openInternal('bookmarks') },
    { label: '下载内容', click: () => openInternal('downloads') },
    { label: '扩展程序', click: () => openInternal('extensions') },
    { type: 'separator' },
    { label: '密码与自动填充', click: () => openInternal('passwords') },
    { label: '清除浏览数据…', click: () => openInternal('privacy') },
    { type: 'separator' },
    { label: '设置', click: () => openInternal('settings') },
    { label: '主题与外观', click: () => openInternal('theme') },
    { label: '快捷键', click: () => openInternal('shortcuts') },
    {
      label: '开发者工具',
      accelerator: 'F12',
      click: () => {
        const tab = tabs && tabs.active
        if (tab) tab.view.webContents.toggleDevTools()
      }
    },
    {
      label: '重新加载图标资源',
      click: () => {
        require('./icons').refresh()
      }
    },
    { type: 'separator' },
    {
      label: '关于 Eggy',
      click: () => openInternal('about')
    },
    { label: '退出', role: 'quit' }
  ]

  Menu.buildFromTemplate(template).popup({ window: win, x: Math.round(x), y: Math.round(y) })
}

module.exports = { buildPageContextMenu, showAppMenu }
