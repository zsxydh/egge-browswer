const fs = require('fs')
const path = require('path')
const { app } = require('electron')

const DEFAULTS = {
  searchEngine: 'baidu',
  homepage: 'eggy://newtab',
  showBookmarksBar: true,
  restoreTabs: true,
  enableExtensions: true,
  sleepTabs: true,
  sleepMinutes: 5,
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
  // 自定义搜索引擎（设置 → 搜索引擎）覆盖内置表
  if (data && data.searchEngines && merged.search) {
    merged.search.engines = { ...(merged.search.engines || {}), ...data.searchEngines }
  }
  return merged
}

function themeFile() {
  return path.join(app.getPath('userData'), 'theme.json')
}

// 写用户主题覆盖：只覆盖传进来的字段，传 null 就删掉恢复默认
function setUserTheme(patch) {
  const p = themeFile()
  if (!patch) {
    try {
      fs.rmSync(p, { force: true })
    } catch {}
    theme = loadTheme()
    return theme
  }
  const cur = readJson(p, {}) || {}
  const next = { ...cur, ...patch }
  for (const key of ['color', 'radius', 'motion', 'layout', 'window', 'icon', 'copy', 'home']) {
    if (patch[key]) next[key] = { ...(cur[key] || {}), ...patch[key] }
  }
  try {
    fs.mkdirSync(path.dirname(p), { recursive: true })
    fs.writeFileSync(p, JSON.stringify(next, null, 2), 'utf8')
  } catch (e) {
    console.error('[theme] write failed', e.message)
  }
  theme = loadTheme()
  return theme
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
  setUserTheme,
  getTheme,
  flush
}
