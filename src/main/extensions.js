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

// ---- 商店 / crx / zip 安装 ----

const crx = require('./crx')

const STORES = {
  chrome: {
    home: 'https://chromewebstore.google.com/',
    crx: (id) =>
      'https://clients2.google.com/service/update2/crx?response=redirect&prodversion=156.0.0.0&acceptformat=crx2,crx3&x=id%3D' +
      encodeURIComponent(id) +
      '%26installsource%3Dondemand%26uc'
  },
  edge: {
    home: 'https://microsoftedge.microsoft.com/addons/Microsoft-Edge-Extensions-Home',
    crx: (id) =>
      'https://edge.microsoft.com/extensionwebstorebase/v1/crx?response=redirect&prodversion=156.0.0.0&acceptformat=crx3&x=id%3D' +
      encodeURIComponent(id) +
      '%26installsource%3Dondemand%26uc'
  }
}

function storeOf(url) {
  const u = String(url || '')
  if (/chromewebstore\.google\.com|chrome\.google\.com\/webstore/.test(u)) return 'chrome'
  if (/microsoftedge\.microsoft\.com\/addons/.test(u)) return 'edge'
  return null
}

// 商店详情页链接 -> 扩展 ID（末尾那串 a-p 的 32 位）
function idFromInput(input) {
  const s = String(input || '').trim()
  if (/^[a-p]{32}$/.test(s)) return s
  const m = s.match(/([a-p]{32})/)
  return m ? m[1] : null
}

async function fetchBuf(url, timeout = 20000) {
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), timeout)
  try {
    const res = await fetch(url, {
      signal: ac.signal,
      redirect: 'follow',
      headers: {
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36 Edg/156.0.0.0'
      }
    })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    return Buffer.from(await res.arrayBuffer())
  } finally {
    clearTimeout(t)
  }
}

async function installBuffer(ses, buf, hint) {
  const tmp = path.join(extRoot(), '.unpack-' + Date.now())
  let unpacked
  try {
    unpacked = crx.unpackTo(buf, tmp)
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true })
    return { ok: false, error: e.message }
  }
  const { dir, manifest } = unpacked
  const name = crx.safeName(crx.localizeName(manifest, dir) || hint, 'extension')
  const dest = path.join(extRoot(), name)
  try {
    const old = (ses.getAllExtensions() || []).find(
      (e) => e.path && path.resolve(e.path) === path.resolve(dest)
    )
    if (old) {
      try {
        ses.removeExtension(old.id)
      } catch {}
    }
    fs.rmSync(dest, { recursive: true, force: true })
    fs.renameSync(dir, dest)
    fs.rmSync(tmp, { recursive: true, force: true })
    const ext = await ses.loadExtension(dest, { allowFileAccess: true })
    console.log('[ext] installed', ext.name, ext.version)
    return {
      ok: true,
      id: ext.id,
      name: ext.name,
      version: ext.version,
      mv: manifest.manifest_version
    }
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true })
    return { ok: false, error: e.message }
  }
}

async function installFromFile(ses, file) {
  const buf = fs.readFileSync(file)
  return installBuffer(ses, buf, path.basename(file).replace(/\.(crx|zip)$/i, ''))
}

async function installFromPicker(ses) {
  const { getMainWindow } = require('./window')
  const res = await dialog.showOpenDialog(getMainWindow() || undefined, {
    title: '选择扩展安装包（.crx / .zip）',
    properties: ['openFile'],
    filters: [{ name: '扩展安装包', extensions: ['crx', 'zip'] }]
  })
  if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true }
  return installFromFile(ses, res.filePaths[0])
}

// 按商店链接 / 扩展 ID 从商店拉 crx
async function installFromStore(ses, input) {
  const s = String(input || '').trim()
  const id = idFromInput(s)
  const tries = []
  if (id) {
    const store = storeOf(s)
    if (store === 'edge') tries.push(['Edge', STORES.edge.crx(id)])
    else if (store === 'chrome') tries.push(['Chrome', STORES.chrome.crx(id)])
    else {
      tries.push(['Chrome', STORES.chrome.crx(id)])
      tries.push(['Edge', STORES.edge.crx(id)])
    }
  } else if (/^https?:\/\//i.test(s) && /\.crx(\?|$)/i.test(s)) {
    tries.push(['直链', s])
  } else {
    return { ok: false, error: '认不出这个链接，贴个商店详情页地址或者 32 位扩展 ID' }
  }

  const errors = []
  for (const [label, url] of tries) {
    try {
      const buf = await fetchBuf(url)
      if (buf.length < 64 || buf.toString('ascii', 0, 4) !== 'Cr24') {
        errors.push(label + '：返回的不是 crx')
        continue
      }
      const res = await installBuffer(ses, buf, id)
      if (res.ok) return { ...res, from: label }
      errors.push(label + '：' + res.error)
    } catch (e) {
      const msg = e.name === 'AbortError' ? '超时（网络到不了商店）' : e.message
      errors.push(label + '：' + msg)
    }
  }
  return { ok: false, error: errors.join(' / ') }
}

module.exports = {
  loadExtensions,
  list,
  installFromFolder,
  remove,
  extRoot,
  toolbar,
  iconFile,
  openPopup,
  STORES,
  storeOf,
  idFromInput,
  installBuffer,
  installFromFile,
  installFromPicker,
  installFromStore
}
