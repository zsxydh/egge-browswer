const fs = require('fs')
const path = require('path')
const { app } = require('electron')

const MAX_ITEMS = 20000
const DEDUPE_MS = 60 * 1000

let items = []
let file = ''
let timer = null

function load() {
  file = path.join(app.getPath('userData'), 'history.json')
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    items = Array.isArray(raw) ? raw : []
  } catch {
    items = []
  }
  return items
}

function isRecordable(url) {
  if (!url) return false
  if (url.startsWith('eggy://')) return false
  if (url.startsWith('devtools://')) return false
  if (url.startsWith('about:')) return false
  return /^https?:/i.test(url)
}

function add(url, title) {
  if (!isRecordable(url)) return
  const now = Date.now()
  const head = items[0]
  if (head && head.url === url && now - head.time < DEDUPE_MS) {
    if (title && head.title !== title) head.title = title
    save()
    return
  }
  items.unshift({ id: now.toString(36) + Math.random().toString(36).slice(2, 6), url, title: title || url, time: now })
  if (items.length > MAX_ITEMS) items.length = MAX_ITEMS
  save()
}

function updateTitle(url, title) {
  if (!url || !title) return
  const hit = items.find((x) => x.url === url)
  if (hit && hit.title !== title) {
    hit.title = title
    save()
  }
}

function query(q, limit = 200) {
  const kw = (q || '').trim().toLowerCase()
  const out = []
  for (const it of items) {
    if (!kw || it.url.toLowerCase().includes(kw) || it.title.toLowerCase().includes(kw)) {
      out.push(it)
      if (out.length >= limit) break
    }
  }
  return out
}

function suggest(q, limit = 6) {
  const kw = (q || '').trim().toLowerCase()
  if (!kw) return []
  const scored = []
  for (const it of items) {
    const u = it.url.toLowerCase()
    const t = it.title.toLowerCase()
    let score = -1
    if (u.includes(kw)) score = 100 - u.indexOf(kw)
    if (t.includes(kw)) score = Math.max(score, 90 - t.indexOf(kw))
    if (u.startsWith(kw)) score += 40
    if (score > 0) scored.push({ score, item: it })
  }
  scored.sort((a, b) => b.score - a.score)
  const seen = new Set()
  const out = []
  for (const s of scored) {
    if (seen.has(s.item.url)) continue
    seen.add(s.item.url)
    out.push(s.item)
    if (out.length >= limit) break
  }
  return out
}

function clear() {
  items = []
  flush()
}

function count() {
  return items.length
}

function save() {
  clearTimeout(timer)
  timer = setTimeout(flush, 1200)
}

function flush() {
  clearTimeout(timer)
  timer = null
  if (!file) return
  try {
    fs.writeFileSync(file, JSON.stringify(items), 'utf8')
  } catch (e) {
    console.error('[history] save failed', e.message)
  }
}

module.exports = { load, add, updateTitle, query, suggest, clear, count, flush }
