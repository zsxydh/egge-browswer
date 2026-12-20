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

function removeItem(id) {
  const idx = items.findIndex((x) => x.id === id)
  if (idx < 0) return 0
  items.splice(idx, 1)
  save()
  return 1
}

function removeUrl(url) {
  const before = items.length
  items = items.filter((x) => x.url !== url)
  save()
  return before - items.length
}

// 按站点聚合，给历史页的「常去站点」用
function sites(limit = 40) {
  const map = new Map()
  for (const it of items) {
    let host = ''
    try {
      host = new URL(it.url).hostname.replace(/^www\./, '')
    } catch {
      continue
    }
    if (!host) continue
    const rec = map.get(host)
    if (!rec) map.set(host, { host, count: 1, last: it.time, title: it.title, url: it.url })
    else {
      rec.count++
      if (it.time > rec.last) {
        rec.last = it.time
        rec.title = it.title
        rec.url = it.url
      }
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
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

module.exports = { load, add, updateTitle, query, suggest, clear, removeItem, removeUrl, sites, count, flush }
