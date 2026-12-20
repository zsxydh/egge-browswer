const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

// CRX3 头：Cr24 | ver(4) | headerLen(4) | header | zip
// CRX2 头：Cr24 | ver(4) | pubKeyLen(4) | sigLen(4) | pubKey | sig | zip
function stripCrxHeader(buf) {
  if (buf.length < 12) throw new Error('文件不完整')
  const magic = buf.toString('ascii', 0, 4)
  if (magic !== 'Cr24') return { zip: buf, type: 'zip' }
  const ver = buf.readUInt32LE(4)
  let start = 0
  if (ver === 3) {
    start = 12 + buf.readUInt32LE(8)
  } else if (ver === 2) {
    start = 16 + buf.readUInt32LE(8) + buf.readUInt32LE(12)
  } else {
    throw new Error('不认识的 CRX 版本：' + ver)
  }
  if (start >= buf.length) throw new Error('CRX 头损坏')
  return { zip: buf.subarray(start), type: 'crx' }
}

function findEocd(buf) {
  const max = Math.min(buf.length, 65557)
  for (let i = buf.length - 22; i >= buf.length - max; i--) {
    if (i < 0) break
    if (buf.readUInt32LE(i) === 0x06054b50) return i
  }
  return -1
}

function listEntries(zip) {
  const eocd = findEocd(zip)
  if (eocd < 0) throw new Error('不是有效的 ZIP（找不到目录结尾）')
  const count = zip.readUInt16LE(eocd + 10)
  let off = zip.readUInt32LE(eocd + 16)
  const out = []
  for (let i = 0; i < count; i++) {
    if (off + 46 > zip.length || zip.readUInt32LE(off) !== 0x02014b50) break
    const method = zip.readUInt16LE(off + 10)
    const compSize = zip.readUInt32LE(off + 20)
    const nameLen = zip.readUInt16LE(off + 28)
    const extraLen = zip.readUInt16LE(off + 30)
    const commentLen = zip.readUInt16LE(off + 32)
    const localOff = zip.readUInt32LE(off + 42)
    const name = zip.toString('utf8', off + 46, off + 46 + nameLen)
    out.push({ name, method, compSize, localOff })
    off += 46 + nameLen + extraLen + commentLen
  }
  return out
}

function extractZip(zip, destDir) {
  const entries = listEntries(zip)
  const root = path.resolve(destDir)
  let files = 0
  for (const e of entries) {
    const name = e.name.replace(/\\/g, '/')
    if (!name || name.startsWith('__MACOSX/')) continue
    const target = path.resolve(root, name)
    if (target !== root && !target.startsWith(root + path.sep)) continue // 防目录穿越
    if (name.endsWith('/')) {
      fs.mkdirSync(target, { recursive: true })
      continue
    }
    const lo = e.localOff
    if (lo + 30 > zip.length || zip.readUInt32LE(lo) !== 0x04034b50) continue
    const localNameLen = zip.readUInt16LE(lo + 26)
    const localExtraLen = zip.readUInt16LE(lo + 28)
    const start = lo + 30 + localNameLen + localExtraLen
    const raw = zip.subarray(start, start + e.compSize)
    let data
    if (e.method === 0) data = raw
    else if (e.method === 8) data = zlib.inflateRawSync(raw)
    else continue
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, data)
    files++
  }
  if (!files) throw new Error('压缩包里没解出文件')
  return files
}

// 从 zip/crx 缓冲解出扩展目录，返回 { dir, manifest }
function unpackTo(buf, destDir) {
  const { zip } = stripCrxHeader(buf)
  fs.rmSync(destDir, { recursive: true, force: true })
  fs.mkdirSync(destDir, { recursive: true })
  extractZip(zip, destDir)
  // 有的包多套了一层目录
  let dir = destDir
  if (!fs.existsSync(path.join(dir, 'manifest.json'))) {
    const subs = fs.readdirSync(destDir, { withFileTypes: true }).filter((d) => d.isDirectory())
    const hit = subs.find((d) => fs.existsSync(path.join(destDir, d.name, 'manifest.json')))
    if (hit) dir = path.join(destDir, hit.name)
  }
  const mf = path.join(dir, 'manifest.json')
  if (!fs.existsSync(mf)) throw new Error('包里没有 manifest.json，不是浏览器扩展')
  let manifest = {}
  try {
    manifest = JSON.parse(fs.readFileSync(mf, 'utf8'))
  } catch {
    throw new Error('manifest.json 解析失败')
  }
  return { dir, manifest }
}

function safeName(s, fallback) {
  const base = String(s || '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .trim()
    .slice(0, 48)
  return base || fallback
}

// 商店扩展常把名字写成 __MSG_name__，从 _locales 里翻出真名
function localizeName(manifest, dir) {
  const raw = String(manifest.name || '')
  const m = raw.match(/^__MSG_(.+)__$/i)
  if (!m) return raw
  const key = m[1].toLowerCase()
  const base = path.join(dir, '_locales')
  const locales = []
  if (manifest.default_locale) locales.push(manifest.default_locale)
  for (const l of ['zh_CN', 'zh', 'en', 'en_US']) if (!locales.includes(l)) locales.push(l)
  try {
    for (const d of fs.readdirSync(base)) if (!locales.includes(d)) locales.push(d)
  } catch {}
  for (const loc of locales) {
    const file = path.join(base, loc, 'messages.json')
    if (!fs.existsSync(file)) continue
    try {
      const json = JSON.parse(fs.readFileSync(file, 'utf8'))
      for (const k of Object.keys(json)) {
        if (k.toLowerCase() === key && json[k] && json[k].message) return String(json[k].message)
      }
    } catch {}
  }
  return key
}

module.exports = {
  stripCrxHeader,
  extractZip,
  unpackTo,
  safeName,
  localizeName,
  listEntries
}
