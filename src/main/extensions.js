const fs = require('fs')
const path = require('path')
const { app, dialog } = require('electron')

function extRoot() {
  const dir = path.join(app.getPath('userData'), 'extensions')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

async function loadExtensions(ses) {
  if (!ses) return []
  const root = extRoot()
  let entries = []
  try {
    entries = fs.readdirSync(root, { withFileTypes: true })
  } catch {
    return []
  }
  const loaded = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const dir = path.join(root, entry.name)
    if (!fs.existsSync(path.join(dir, 'manifest.json'))) continue
    try {
      const ext = await ses.loadExtension(dir, { allowFileAccess: true })
      loaded.push(ext)
      console.log('[ext] loaded', ext.name, ext.version)
    } catch (e) {
      console.warn('[ext] load failed', entry.name, e.message)
    }
  }
  return loaded
}

function list(ses) {
  try {
    return (ses.getAllExtensions() || []).map((e) => ({
      id: e.id,
      name: e.name,
      version: e.version,
      path: e.path,
      manifest: e.manifest ? { name: e.manifest.name, version: e.manifest.version } : null
    }))
  } catch {
    return []
  }
}

async function installFromFolder(ses) {
  const { getMainWindow } = require('./window')
  const w = getMainWindow()
  const res = await dialog.showOpenDialog(w || undefined, {
    title: '选择已解压的扩展目录（里面要有 manifest.json）',
    properties: ['openDirectory']
  })
  if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true }
  const src = res.filePaths[0]
  if (!fs.existsSync(path.join(src, 'manifest.json'))) {
    return { ok: false, error: '这个目录里没有 manifest.json，不是扩展目录' }
  }
  const name = path.basename(src)
  const dest = path.join(extRoot(), name)
  try {
    if (fs.existsSync(dest)) {
      const okDir = path.resolve(dest)
      if (fs.rmSync) fs.rmSync(okDir, { recursive: true, force: true })
    }
    fs.cpSync(src, dest, { recursive: true })
    const ext = await ses.loadExtension(dest, { allowFileAccess: true })
    return { ok: true, name: ext.name, version: ext.version, id: ext.id }
  } catch (e) {
    return { ok: false, error: e.message }
  }
}

function remove(ses, id) {
  try {
    const before = ses.getAllExtensions().find((e) => e.id === id)
    ses.removeExtension(id)
    if (before && before.path) {
      try {
        fs.rmSync(before.path, { recursive: true, force: true })
      } catch {}
    }
    return true
  } catch {
    return false
  }
}

// ---- 工具栏图标与 popup ----

function actionOf(ext) {
  const m = (ext && ext.manifest) || {}
  return m.action || m.browser_action || null
}

function iconFileFor(ext) {
  const action = actionOf(ext)
  if (!action || !action.default_icon || !ext.path) return null
  let rel = action.default_icon
  if (typeof rel === 'object') {
    const keys = Object.keys(rel).sort((a, b) => Number(b) - Number(a))
    rel = rel[keys[0]]
  }
  if (!rel) return null
  let target = path.join(ext.path, rel)
  if (!fs.existsSync(target)) {
    const alt = path.join(ext.path, 'icons')
    if (fs.existsSync(alt)) {
      const found = fs
        .readdirSync(alt)
        .filter((f) => /\.(png|jpg|jpeg|svg|webp)$/i.test(f))
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0]
      if (found) target = path.join(alt, found)
    }
  }
  try {
    if (fs.existsSync(target) && path.resolve(target).startsWith(path.resolve(ext.path))) return target
  } catch {}
  return null
}

function findExt(id) {
  const { getSession } = require('./session')
  const sessions = [getSession()]
  try {
    const { getIncognitoSession } = require('./session')
    sessions.push(getIncognitoSession())
  } catch {}
  for (const ses of sessions) {
    if (!ses) continue
    try {
      const hit = (ses.getAllExtensions() || []).find((e) => e.id === id)
      if (hit) return { ext: hit, ses }
    } catch {}
  }
  return null
}

function iconFile(id) {
  const hit = findExt(id)
  return hit ? iconFileFor(hit.ext) : null
}

function toolbar(ses) {
  try {
    return (ses.getAllExtensions() || []).map((e) => {
      const action = actionOf(e)
      return {
        id: e.id,
        name: e.name,
        version: e.version,
        icon: iconFileFor(e) ? '/exticon/' + e.id : null,
        popup: action && action.default_popup ? action.default_popup : null,
        title: (action && action.default_title) || e.name
      }
    })
  } catch {
    return []
  }
}

let popupWin = null

function openPopup(id, anchor) {
  const hit = findExt(id)
  if (!hit) return { ok: false, error: '扩展没在运行' }
  const action = actionOf(hit.ext)
  if (!action || !action.default_popup) return { ok: false, error: '这个扩展没有弹窗页面' }
  if (popupWin && !popupWin.isDestroyed()) {
    popupWin.close()
    popupWin = null
  }
  const { BrowserWindow } = require('electron')
  const ax = anchor && typeof anchor.x === 'number' ? Math.round(anchor.x) : undefined
  const ay = anchor && typeof anchor.y === 'number' ? Math.round(anchor.y) : undefined
  popupWin = new BrowserWindow({
    width: 400,
    height: 540,
    x: ax,
    y: ay,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    backgroundColor: '#FFFFFF',
    webPreferences: {
      partition: require('./session').PERSIST,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  popupWin.setMenuBarVisibility(false)
  popupWin.loadURL(`chrome-extension://${hit.ext.id}/${action.default_popup}`)
  popupWin.on('blur', () => {
    if (popupWin && !popupWin.isDestroyed()) popupWin.close()
  })
  popupWin.on('closed', () => {
    popupWin = null
  })
  return { ok: true }
}

module.exports = {
  loadExtensions,
  list,
  installFromFolder,
  remove,
  extRoot,
  toolbar,
  iconFile,
  openPopup
}
