const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { app, safeStorage } = require('electron')

// 密码库：PBKDF2-SHA256 派生主密钥 → AES-256-GCM 加密整个条目表
// 文件再用 safeStorage（Windows 上是 DPAPI）包一层，绑当前系统账户，拷走也解不开
const ITER = 150000
const FILE = 'vault.bin'

let key = null
let entries = null
let masterSalt = null

function file() {
  return path.join(app.getPath('userData'), FILE)
}

function derive(master, salt) {
  return crypto.pbkdf2Sync(String(master), salt, ITER, 32, 'sha256')
}

function seal(k, obj) {
  const iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', k, iv)
  const body = Buffer.concat([c.update(Buffer.from(JSON.stringify(obj), 'utf8')), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body])
}

function open_(k, buf) {
  const iv = buf.subarray(0, 12)
  const tag = buf.subarray(12, 28)
  const body = buf.subarray(28)
  const d = crypto.createDecipheriv('aes-256-gcm', k, iv)
  d.setAuthTag(tag)
  return JSON.parse(Buffer.concat([d.update(body), d.final()]).toString('utf8'))
}

function readEnvelope() {
  const f = file()
  if (!fs.existsSync(f)) return null
  const raw = fs.readFileSync(f)
  try {
    const env = JSON.parse(raw.toString('utf8'))
    if (env && env.v) return env
  } catch {}
  if (safeStorage && safeStorage.isEncryptionAvailable()) {
    try {
      const env = JSON.parse(safeStorage.decryptString(raw))
      if (env && env.v) return env
    } catch {}
  }
  return null
}

function writeEnvelope(env) {
  const text = JSON.stringify(env)
  if (safeStorage && safeStorage.isEncryptionAvailable()) {
    fs.writeFileSync(file(), safeStorage.encryptString(text))
  } else {
    fs.writeFileSync(file(), text, 'utf8')
  }
}

function exists() {
  return !!readEnvelope()
}

function isUnlocked() {
  return !!key
}

function persist() {
  const env = {
    v: 1,
    kdf: 'pbkdf2-sha256',
    iter: ITER,
    salt: masterSalt.toString('base64'),
    blob: seal(key, entries).toString('base64'),
    updated: Date.now()
  }
  writeEnvelope(env)
}

function create(master) {
  if (!master || String(master).length < 6) return { ok: false, error: '主密码至少 6 位' }
  if (exists()) return { ok: false, error: '密码库已经存在了' }
  masterSalt = crypto.randomBytes(16)
  key = derive(master, masterSalt)
  entries = []
  persist()
  return { ok: true }
}

function unlock(master) {
  const env = readEnvelope()
  if (!env) return { ok: false, error: '还没有密码库' }
  const salt = Buffer.from(env.salt, 'base64')
  const k = derive(master, salt)
  try {
    const list = open_(k, Buffer.from(env.blob, 'base64'))
    masterSalt = salt
    key = k
    entries = Array.isArray(list) ? list : []
    return { ok: true, count: entries.length }
  } catch {
    return { ok: false, error: '主密码不对' }
  }
}

function lock() {
  key = null
  entries = null
  masterSalt = null
  return { ok: true }
}

function destroy() {
  lock()
  try {
    fs.rmSync(file(), { force: true })
  } catch {}
  return { ok: true }
}

function require_() {
  if (!key || !entries) throw new Error('密码库还没解锁')
  return entries
}

function list() {
  const rows = require_()
  return rows
    .slice()
    .sort((a, b) => (a.site || '').localeCompare(b.site || '', 'zh'))
    .map((e) => ({
      id: e.id,
      site: e.site,
      url: e.url,
      user: e.user,
      note: e.note,
      updated: e.updated,
      hasPass: !!e.pass
    }))
}

function save(body) {
  const rows = require_()
  const item = {
    id: body.id || crypto.randomBytes(8).toString('hex'),
    site: String(body.site || '').trim() || '未命名站点',
    url: String(body.url || '').trim(),
    user: String(body.user || '').trim(),
    pass: String(body.pass || ''),
    note: String(body.note || ''),
    updated: Date.now()
  }
  const idx = rows.findIndex((e) => e.id === item.id)
  if (idx >= 0) {
    if (!item.pass) item.pass = rows[idx].pass
    rows[idx] = item
  } else {
    rows.push(item)
  }
  persist()
  return { ok: true, id: item.id }
}

function remove(id) {
  const rows = require_()
  const idx = rows.findIndex((e) => e.id === id)
  if (idx < 0) return { ok: false }
  rows.splice(idx, 1)
  persist()
  return { ok: true }
}

function reveal(id) {
  const rows = require_()
  const hit = rows.find((e) => e.id === id)
  return { ok: !!hit, pass: hit ? hit.pass : '' }
}

function changeMaster(oldPass, nextPass) {
  const env = readEnvelope()
  if (!env) return { ok: false, error: '还没有密码库' }
  const res = unlock(oldPass)
  if (!res.ok) return res
  if (!nextPass || String(nextPass).length < 6) return { ok: false, error: '新主密码至少 6 位' }
  masterSalt = crypto.randomBytes(16)
  key = derive(nextPass, masterSalt)
  persist()
  return { ok: true }
}

function status() {
  let count = 0
  if (entries) count = entries.length
  return { exists: exists(), unlocked: isUnlocked(), count, encrypted: !!(safeStorage && safeStorage.isEncryptionAvailable()) }
}

module.exports = {
  exists,
  isUnlocked,
  create,
  unlock,
  lock,
  destroy,
  list,
  save,
  remove,
  reveal,
  changeMaster,
  status
}
