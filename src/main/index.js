const { app, BrowserWindow } = require('electron')
const { registerSchemes, registerProtocol } = require('./protocol')

registerSchemes()

app.setName('Eggy')
if (process.platform === 'win32') app.setAppUserModelId('com.eggy.browser')

const settings = require('./store/settings')
const history = require('./store/history')
const bookmarks = require('./store/bookmarks')
const downloads = require('./store/downloads')
const api = require('./api')
const debug = require('./debug')
const { initSession, initIncognitoSession } = require('./session')
const win = require('./window')
const { registerIpc } = require('./ipc')
const { attachShortcuts } = require('./shortcuts')
const { loadExtensions } = require('./extensions')

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (event, argv) => {
    win.focusMain(argv)
  })

  app.whenReady().then(boot)

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) win.createMainWindow()
  })

  app.on('before-quit', () => {
    settings.flush()
    history.flush()
    bookmarks.flush()
    downloads.flush()
  })
}

let booted = false

function refreshExtensionToolbar() {
  try {
    const { getSession } = require('./session')
    const list = require('./extensions').toolbar(getSession())
    win.setExtensions(list)
  } catch (e) {
    console.warn('[ext] toolbar', e.message)
  }
}

async function boot() {
  if (booted) return
  booted = true

  settings.loadSettings()
  history.load()
  bookmarks.load()
  downloads.load()

  const ses = initSession()
  initIncognitoSession()
  registerProtocol(api.handle)
  registerIpc()
  require('./panel').register()
  require('./scrollbars').register()
  require('./devtools').register()
  attachShortcuts()

  // 命令行可以直接带一个网址，也支持 eggy://settings 这种内部页（调试和快捷方式都用得上）
  const startUrl = (process.argv || []).find((a) => /^(https?|eggy):\/\//i.test(a))
  win.createMainWindow(startUrl)

  if (settings.getSetting('enableExtensions')) {
    loadExtensions(ses)
      .then(() => refreshExtensionToolbar())
      .catch((e) => console.warn('[ext]', e.message))
  }

  if (process.env.EGGY_SHOT || process.env.EGGY_SHOT_PAGE) {
    setTimeout(async () => {
      const w = win.getMainWindow()
      const tabs = win.getTabs()
      try {
        if (w && process.env.EGGY_MAX) {
          w.maximize()
          await new Promise((r) => setTimeout(r, 700))
        }
        if (w) await debug.capture(w.webContents, process.env.EGGY_SHOT)

        // 在外壳里跑 JS（调试按钮点击用：EGGY_EXEC_SHELL）
        if (w && process.env.EGGY_EXEC_SHELL) {
          try {
            const r = await w.webContents.executeJavaScript(process.env.EGGY_EXEC_SHELL)
            await new Promise((res) => setTimeout(res, Number(process.env.EGGY_WAIT || 600)))
            const { BrowserWindow } = require('electron')
            const extra = BrowserWindow.getAllWindows().filter((x) => x !== w && x.isVisible()).length
            console.log('[shell-exec]', JSON.stringify(r), 'visiblePanels=' + extra)
            if (process.env.EGGY_SHOT_EXTRA && extra) {
              const t = BrowserWindow.getAllWindows().filter((x) => x !== w && x.isVisible())[0]
              if (process.env.EGGY_EXEC_EXTRA) {
                try {
                  await t.webContents.executeJavaScript(process.env.EGGY_EXEC_EXTRA)
                  await new Promise((res) => setTimeout(res, 400))
                } catch (e) {
                  console.log('[extra-exec]', e.message)
                }
              }
              await debug.capture(t.webContents, process.env.EGGY_SHOT_EXTRA)
            }
          } catch (e) {
            console.log('[shell-exec]', e.message)
          }
        }

        // 自绘菜单截图（调试用：EGGY_SHOT_MENU=路径）
        if (process.env.EGGY_SHOT_MENU && w) {
          try {
            require('./menu').showAppMenu(w, 40, 48)
            await new Promise((r) => setTimeout(r, 800))
            const { BrowserWindow } = require('electron')
            const panelWin = BrowserWindow.getAllWindows().find((x) => x !== w && x.isVisible())
            if (panelWin) await debug.capture(panelWin.webContents, process.env.EGGY_SHOT_MENU)
            else console.log('[menu-shot] panel not found')
          } catch (e) {
            console.log('[menu-shot]', e.message)
          }
        }

        if (tabs && tabs.active) {
          const wc = tabs.active.view.webContents
          // 滚动条拖动自测（EGGY_DRAG=1）：在滚动条上按一下拖一段，看 scrollY 有没有变
          if (process.env.EGGY_DRAG) {
            try {
              const b = tabs.active.view.getBounds()
              const sx = b.width - 11
              const y0 = Math.round(b.height * 0.25)
              const y1 = y0 + 90
              const send = (type, y, extra) =>
                wc.sendInputEvent(Object.assign({ type, x: sx, y, button: 'left', clickCount: 1 }, extra || {}))
              const before = await wc.executeJavaScript('window.scrollY')
              send('mouseDown', y0)
              for (let i = 1; i <= 6; i++) {
                send('mouseMove', Math.round(y0 + ((y1 - y0) * i) / 6))
                await new Promise((r) => setTimeout(r, 30))
              }
              send('mouseUp', y1)
              await new Promise((r) => setTimeout(r, 150))
              const after = await wc.executeJavaScript('window.scrollY')
              console.log('[drag]', JSON.stringify({ sx, y0, y1, before, after }))
            } catch (e) {
              console.log('[drag]', e.message)
            }
          }
          // 截图前可以在页面里跑一段 JS（调试用：EGGY_EXEC="window.scrollTo(0,9999)"）
          if (process.env.EGGY_EXEC) {
            try {
              await wc.executeJavaScript(process.env.EGGY_EXEC)
              await new Promise((r) => setTimeout(r, Number(process.env.EGGY_WAIT || 350)))
            } catch (e) {
              console.log('[exec]', e.message)
            }
          }
          if (process.env.EGGY_SHOT_PAGE) {
            await debug.capture(wc, process.env.EGGY_SHOT_PAGE)
          }
          console.log(
            '[probe]',
            JSON.stringify({
              url: wc.getURL(),
              title: wc.getTitle(),
              loading: wc.isLoading(),
              crashed: wc.isCrashed(),
              views: w.contentView.children.length,
              bounds: tabs.active.view.getBounds()
            })
          )
          const r = await Promise.race([
            wc.executeJavaScript('document.title + " || " + (document.body ? document.body.innerText.replace(/\\s+/g, " ").slice(0, 160) : "no-body")'),
            new Promise((res) => setTimeout(() => res('EXEC-TIMEOUT'), 3000))
          ])
          console.log('[exec]', r)
        }
      } catch (e) {
        console.log('[probe/failed]', e.message)
      } finally {
        app.quit()
      }
    }, 4500)
  }
}
