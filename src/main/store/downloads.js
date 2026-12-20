const fs = require('fs')
const path = require('path')
const { app } = require('electron')

let items = []
let file = ''
let timer = null
let seq = 0

function load() {
  file = path.join(app.getPath('userData'), 'downloads.json')
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    items = Array.isArray(raw) ? raw : []
  } catch {
    items = []
  }
  for (const it of items) {
    if (it.state === 'progressing') it.state = 'interrupted'
  }
  return items
}

function track(item) {
  seq += 1
  const id = 'd' + Date.now().toString(36) + seq
  const rec = {
    id,
    filename: item.getFilename(),
    url: item.getURL(),
    savePath: '',
    total: item.getTotalBytes(),
    received: item.getReceivedBytes(),
    state: 'progressing',
    started: Date.now(),
    mime: item.getMimeType()
  }
  items.unshift(rec)
  if (items.length > 300) items.length = 300

  item.on('updated', (e, state) => {
    rec.received = item.getReceivedBytes()
    rec.total = item.getTotalBytes()
    rec.state = state === 'interrupted' ? 'interrupted' : 'progressing'
    rec.savePath = item.getSavePath() || rec.savePath
    save()
  })

  item.once('done', (e, state) => {
    rec.state = state
    rec.savePath = item.getSavePath()
    rec.received = item.getReceivedBytes()
    rec.total = item.getTotalBytes() || rec.received
    rec.done = Date.now()
    flush()
  })

  return rec
}

function list() {
  return items
}

function remove(id) {
  const idx = items.findIndex((d) => d.id === id)
  if (idx >= 0) {
    items.splice(idx, 1)
    flush()
    return true
  }
  return false
}

function clearFinished() {
  items = items.filter((d) => d.state === 'progressing')
  flush()
}

function get(id) {
  return items.find((d) => d.id === id)
}

function save() {
  clearTimeout(timer)
  timer = setTimeout(flush, 1500)
}

function flush() {
  clearTimeout(timer)
  timer = null
  if (!file) return
  try {
    fs.writeFileSync(file, JSON.stringify(items), 'utf8')
  } catch (e) {
    console.error('[downloads] save failed', e.message)
  }
}

module.exports = { load, track, list, remove, get, clearFinished, flush }
