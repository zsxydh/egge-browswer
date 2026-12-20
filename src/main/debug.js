const path = require('path')

const enabled = !!process.env.EGGY_DEBUG

function logConsole(wc, tag) {
  if (!enabled || !wc) return
  wc.on('console-message', (...args) => {
    const d = args[1]
    if (d && typeof d === 'object' && 'message' in d) {
      console.log(`[${tag}]`, d.level, d.message, (d.sourceId || '') + ':' + (d.lineNumber || ''))
    } else {
      console.log(`[${tag}]`, args[2], (args[4] || '') + ':' + (args[3] || ''))
    }
  })
  wc.on('preload-error', (e, p, err) => {
    console.log(`[${tag}] preload-error`, p, err && err.message)
  })
  wc.on('render-process-gone', (e, details) => {
    console.log(`[${tag}] render-process-gone`, JSON.stringify(details))
  })
  wc.on('did-start-loading', () => console.log(`[${tag}] did-start-loading`))
  wc.on('dom-ready', () => console.log(`[${tag}] dom-ready`, wc.getURL()))
  wc.on('did-finish-load', () => console.log(`[${tag}] did-finish-load`, wc.getTitle()))
  wc.on('did-fail-load', (e, code, desc, url) => {
    if (code !== -3) console.log(`[${tag}] did-fail-load`, code, desc, url)
  })
  if (typeof wc.isCrashed === 'function') {
    wc.on('render-process-gone', (e, details) => console.log(`[${tag}] gone`, JSON.stringify(details)))
  }
}

async function capture(wc, file) {
  if (!enabled || !wc) return
  const fs = require('fs')
  try {
    const img = await wc.capturePage()
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, img.toPNG())
    console.log('[shot] saved', file)
  } catch (e) {
    console.log('[shot] failed', e.message)
  }
}

module.exports = { enabled, logConsole, capture }
