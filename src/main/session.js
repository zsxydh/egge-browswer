const { session } = require('electron')
const downloads = require('./store/downloads')
const settings = require('./store/settings')

const PERSIST = 'persist:eggy'
let ses = null

function chromeUA() {
  const chrome = process.versions.chrome || '120.0.0.0'
  let plat = 'X11; Linux x86_64'
  if (process.platform === 'win32') plat = 'Windows NT 10.0; Win64; x64'
  else if (process.platform === 'darwin') plat = 'Macintosh; Intel Mac OS X 10_15_7'
  return `Mozilla/5.0 (${plat}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chrome} Safari/537.36`
}

const ALLOWED_PERMISSIONS = new Set([
  'fullscreen',
  'clipboard-sanitized-write',
  'pointerLock',
  'accessibility-events'
])

// 站点权限：默认只放行上面几个安全的，别的一律拒；用户可以在「隐私与安全」里给某个站点单独放行
const log = []
const MAX_LOG = 200

function originOf(wc) {
  try {
    const url = wc && wc.getURL ? wc.getURL() : ''
    return url ? new URL(url).origin : ''
  } catch {
    return ''
  }
}

function ruleFor(origin, permission) {
  const rules = settings.getSetting('permissionRules') || {}
  const site = rules[origin]
  if (site && typeof site[permission] === 'boolean') return site[permission]
  return null
}

function record(origin, permission, allowed) {
  if (!origin) return
  log.unshift({ origin, permission, allowed, at: Date.now() })
  if (log.length > MAX_LOG) log.length = MAX_LOG
}

function decide(wc, permission) {
  const origin = originOf(wc)
  const forced = ruleFor(origin, permission)
  const allowed = forced === null ? ALLOWED_PERMISSIONS.has(permission) : forced
  record(origin, permission, allowed)
  return allowed
}

function initSession() {
  ses = session.fromPartition(PERSIST)
  ses.setUserAgent(chromeUA())

  ses.setPermissionRequestHandler((wc, permission, callback) => {
    callback(decide(wc, permission))
  })

  ses.setPermissionCheckHandler((wc, permission) => decide(wc, permission))

  ses.on('will-download', (event, item) => {
    downloads.track(item)
  })

  return ses
}

function getSession() {
  return ses || session.fromPartition(PERSIST)
}

let incognitoSes = null

// 无痕分区：内存态，关掉窗口就没了
function initIncognitoSession() {
  incognitoSes = session.fromPartition('incognito-eggy')
  incognitoSes.setUserAgent(chromeUA())
  incognitoSes.setPermissionRequestHandler((wc, permission, callback) => {
    callback(decide(wc, permission))
  })
  incognitoSes.setPermissionCheckHandler((wc, permission) => decide(wc, permission))
  incognitoSes.on('will-download', (event, item) => {
    downloads.track(item)
  })
  return incognitoSes
}

function getIncognitoSession() {
  return incognitoSes || session.fromPartition('incognito-eggy')
}

function permissionLog() {
  return log.slice(0, 60)
}

function setRule(origin, permission, allowed) {
  const rules = Object.assign({}, settings.getSetting('permissionRules') || {})
  if (!rules[origin]) rules[origin] = {}
  if (allowed === null) delete rules[origin][permission]
  else rules[origin][permission] = !!allowed
  if (Object.keys(rules[origin]).length === 0) delete rules[origin]
  settings.setSettings({ permissionRules: rules })
  return rules
}

function clearPermissions() {
  settings.setSettings({ permissionRules: {} })
  return {}
}

module.exports = {
  PERSIST,
  initSession,
  initIncognitoSession,
  getSession,
  getIncognitoSession,
  chromeUA,
  ALLOWED_PERMISSIONS,
  permissionLog,
  setRule,
  clearPermissions
}
