const fs = require('fs')
const path = require('path')
const { app } = require('electron')

const DEFAULTS = {
  searchEngine: 'baidu',
  homepage: 'eggy://newtab',
  showBookmarksBar: true,
  restoreTabs: true,
  enableExtensions: true,
  window: { width: 1280, height: 820, x: null, y: null, maximized: false }
}

let data = { ...DEFAULTS }
let theme = null
let file = ''
let timer = null

function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'))
  } catch {
    return fallback
  }
}

function loadTheme() {
  const base = readJson(path.join(app.getAppPath(), 'theme', 'theme.json'), null)
  const user = readJson(path.join(app.getPath('userData'), 'theme.json'), null)
  const merged = { ...(base || {}), ...(user || {}) }
  merged.color = { ...(base && base.color), ...(user && user.color) }
  merged.radius = { ...(base && base.radius), ...(user && user.radius) }
  merged.motion = { ...(base && base.motion), ...(user && user.motion) }
  merged.copy = { ...(base && base.copy), ...(user && user.copy) }
  merged.search = { ...(base && base.search), ...(user && user.search) }
  merged.layout = { ...(base && base.layout), ...(user && user.layout) }
  merged.window = { ...(base && base.window), ...(user && user.window) }
  merged.icon = { ...(base && base.icon), ...(user && user.icon) }
  return merged
}

function loadSettings() {
  file = path.join(app.getPath('userData'), 'settings.json')
  const raw = readJson(file, null)
  if (raw) {
    data = { ...DEFAULTS, ...raw, window: { ...DEFAULTS.window, ...(raw.window || {}) } }
  }
  theme = loadTheme()
  return data
}

function getSettings() {
  return data
}

function getSetting(key) {
  return data[key]
}

function setSettings(patch = {}) {
  data = { ...data, ...patch, window: { ...data.window, ...(patch.window || {}) } }
  save()
  return data
}

function setWindowState(patch = {}) {
  data.window = { ...data.window, ...patch }
  save()
}

function save() {
  if (!file) file = path.join(app.getPath('userData'), 'settings.json')
  clearTimeout(timer)
  timer = setTimeout(flush, 400)
}

function flush() {
  clearTimeout(timer)
  timer = null
  try {
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8')
  } catch (e) {
    console.error('[settings] save failed', e.message)
  }
}

function getTheme() {
  return theme || (theme = loadTheme())
}

module.exports = {
  DEFAULTS,
  loadSettings,
  getSettings,
  getSetting,
  setSettings,
  setWindowState,
  getTheme,
  flush
}
