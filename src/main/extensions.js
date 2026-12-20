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

module.exports = { loadExtensions, list, installFromFolder, remove, extRoot }
