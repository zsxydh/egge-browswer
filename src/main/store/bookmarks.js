const fs = require('fs')
const path = require('path')
const { app } = require('electron')

let items = []
let file = ''
let timer = null

function load() {
  file = path.join(app.getPath('userData'), 'bookmarks.json')
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    items = Array.isArray(raw) ? raw : []
  } catch {
    items = []
  }
  return items
}

function list() {
  return items
}

function has(url) {
  return items.some((b) => b.url === url)
}

const DEFAULT_FOLDER = '书签栏'

function folders() {
  const set = new Set([DEFAULT_FOLDER])
  for (const b of items) if (b.folder) set.add(b.folder)
  return [...set]
}

function add({ url, title, favicon, folder }) {
  if (!url || url.startsWith('eggy://')) return null
  const exist = items.find((b) => b.url === url)
  if (exist) {
    if (folder && exist.folder !== folder) {
      exist.folder = folder
      save()
    }
    return exist
  }
  const item = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    url,
    title: title || url,
    favicon: favicon || null,
    folder: folder || DEFAULT_FOLDER,
    added: Date.now()
  }
  items.push(item)
  save()
  return item
}

function remove(id) {
  const idx = items.findIndex((b) => b.id === id)
  if (idx >= 0) {
    items.splice(idx, 1)
    save()
    return true
  }
  return false
}

function removeByUrl(url) {
  const idx = items.findIndex((b) => b.url === url)
  if (idx >= 0) {
    items.splice(idx, 1)
    save()
    return true
  }
  return false
}

function toggle({ url, title, favicon }) {
  if (has(url)) {
    removeByUrl(url)
    return false
  }
  add({ url, title, favicon })
  return true
}

function reorder(ids) {
  const map = new Map(items.map((b) => [b.id, b]))
  const next = []
  for (const id of ids) {
    const it = map.get(id)
    if (it) {
      next.push(it)
      map.delete(id)
    }
  }
  for (const it of map.values()) next.push(it)
  items = next
  save()
}

function save() {
  clearTimeout(timer)
  timer = setTimeout(flush, 600)
}

function flush() {
  clearTimeout(timer)
  timer = null
  if (!file) return
  try {
    fs.writeFileSync(file, JSON.stringify(items, null, 2), 'utf8')
  } catch (e) {
    console.error('[bookmarks] save failed', e.message)
  }
}

module.exports = { load, list, has, add, remove, removeByUrl, toggle, reorder, flush, folders, DEFAULT_FOLDER }
