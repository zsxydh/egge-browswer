const { session } = require('electron')
const downloads = require('./store/downloads')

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

function initSession() {
  ses = session.fromPartition(PERSIST)
  ses.setUserAgent(chromeUA())

  ses.setPermissionRequestHandler((wc, permission, callback) => {
    callback(ALLOWED_PERMISSIONS.has(permission))
  })

  ses.setPermissionCheckHandler((wc, permission) => ALLOWED_PERMISSIONS.has(permission))

  ses.on('will-download', (event, item) => {
    downloads.track(item)
  })

  return ses
}

function getSession() {
  return ses || session.fromPartition(PERSIST)
}

module.exports = { PERSIST, initSession, getSession, chromeUA }
