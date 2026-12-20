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
const { initSession } = require('./session')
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

async function boot() {
  if (booted) return
  booted = true

  settings.loadSettings()
  history.load()
  bookmarks.load()
  downloads.load()

  const ses = initSession()
  registerProtocol(api.handle)
  registerIpc()
  attachShortcuts()

  const startUrl = (process.argv || []).find((a) => /^https?:\/\//i.test(a))
  win.createMainWindow(startUrl)

  if (settings.getSetting('enableExtensions')) {
    loadExtensions(ses).catch((e) => console.warn('[ext]', e.message))
  }

  if (process.env.EGGY_SHOT) {
    setTimeout(async () => {
      const w = win.getMainWindow()
      const tabs = win.getTabs()
      try {
        if (w) await debug.capture(w.webContents, process.env.EGGY_SHOT)
        if (tabs && tabs.active) {
          const wc = tabs.active.view.webContents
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
