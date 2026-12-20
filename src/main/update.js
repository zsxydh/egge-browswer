// 自更新：查 GitHub Release → 走加速镜像下载安装包 → 静默覆盖安装
// 不做代码签名，Windows 蓝色 SmartScreen 提示不管它（覆盖安装会保留用户数据）
const fs = require('fs')
const path = require('path')
const https = require('https')
const { spawn } = require('child_process')
const { app, net } = require('electron')

const REPO = 'zsxydh/egge-browswer'
const API_LATEST = `https://api.github.com/repos/${REPO}/releases/latest`

// 依次试：直连 → gh-proxy.com → ghfast.top → ghproxy.net → hub.gitmirror.com
const MIRRORS = [
  { name: '直连 GitHub', wrap: (u) => u },
  { name: 'gh-proxy.com', wrap: (u) => 'https://gh-proxy.com/' + u },
  { name: 'ghfast.top', wrap: (u) => 'https://ghfast.top/' + u },
  { name: 'ghproxy.net', wrap: (u) => 'https://ghproxy.net/' + u },
  { name: 'hub.gitmirror.com', wrap: (u) => 'https://hub.gitmirror.com/' + u }
]

let job = {
  status: 'idle', // idle | downloading | done | error
  version: null,
  mirror: null,
  received: 0,
  total: 0,
  file: null,
  error: null,
  startedAt: 0
}

function githubGet(url, timeout = 8000) {
  return new Promise((resolve) => {
    const req = https.get(
      url,
      { headers: { 'user-agent': 'Eggy', accept: 'application/vnd.github+json' }, timeout },
      (r) => {
        // 跟随重定向
        if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location) {
          r.resume()
          return resolve(githubGet(r.headers.location, timeout))
        }
        let buf = ''
        r.on('data', (d) => (buf += d))
        r.on('end', () => {
          if (r.statusCode === 404) return resolve({ ok: false, reason: 'no-release' })
          if (r.statusCode !== 200) return resolve({ ok: false, reason: 'HTTP ' + r.statusCode })
          try {
            resolve({ ok: true, data: JSON.parse(buf) })
          } catch {
            resolve({ ok: false, reason: '返回内容解析失败' })
          }
        })
        r.on('error', (e) => resolve({ ok: false, reason: e.message }))
      }
    )
    req.on('timeout', () => {
      req.destroy()
      resolve({ ok: false, reason: 'timeout' })
    })
    req.on('error', (e) => resolve({ ok: false, reason: e.code || e.message }))
  })
}

async function check() {
  const res = await githubGet(API_LATEST)
  if (!res.ok) return { ok: false, reason: res.reason }
  const j = res.data
  const latest = String(j.tag_name || '').replace(/^v/, '')
  const assets = Array.isArray(j.assets) ? j.assets : []
  // 找 Windows 安装包（Eggy-<ver>-x64.exe）
  const setup =
    assets.find((a) => /\.exe$/i.test(a.name) && /x64/i.test(a.name)) ||
    assets.find((a) => /\.exe$/i.test(a.name)) ||
    null
  const zip = assets.find((a) => /\.zip$/i.test(a.name)) || null
  return {
    ok: true,
    latest,
    current: app.getVersion(),
    publishedAt: j.published_at || null,
    url: j.html_url || null,
    asset: setup
      ? { name: setup.name, size: setup.size, url: setup.browser_download_url }
      : null,
    zip: zip ? { name: zip.name, size: zip.size, url: zip.browser_download_url } : null
  }
}

function targetDir() {
  const dir = path.join(app.getPath('userData'), 'updates')
  try {
    fs.mkdirSync(dir, { recursive: true })
  } catch {}
  return dir
}

function downloadOne(url, file) {
  return new Promise((resolve, reject) => {
    const req = net.request({ url, redirect: 'follow' })
    req.setHeader('user-agent', 'Eggy')
    req.on('response', (res) => {
      if (res.statusCode !== 200) {
        res.resume?.()
        return reject(new Error('HTTP ' + res.statusCode))
      }
      const len = Number(res.headers['content-length'] || 0)
      job.total = len || 0
      job.received = 0
      const ws = fs.createWriteStream(file)
      res.on('data', (chunk) => {
        job.received += chunk.length
      })
      res.pipe(ws)
      ws.on('finish', () => resolve({ size: job.received }))
      ws.on('error', reject)
      res.on('error', reject)
    })
    req.on('error', reject)
    req.end()
  })
}

async function download(assetUrl, version) {
  if (!assetUrl) return { ok: false, reason: '没有可下载的安装包' }
  if (job.status === 'downloading') return { ok: true, already: true, status: job.status }
  job = {
    status: 'downloading',
    version: version || null,
    mirror: null,
    received: 0,
    total: 0,
    file: null,
    error: null,
    startedAt: Date.now()
  }
  const name = path.basename(new URL(assetUrl).pathname) || `Eggy-${version}-x64.exe`
  const file = path.join(targetDir(), name)

  const fails = []
  for (const m of MIRRORS) {
    const url = m.wrap(assetUrl)
    job.mirror = m.name
    job.received = 0
    job.total = 0
    try {
      const r = await downloadOne(url, file)
      // 小于 20MB 基本是被中间页/错误页顶了
      if (!r.size || r.size < 20 * 1024 * 1024) {
        throw new Error('文件太小（' + Math.round((r.size || 0) / 1024) + ' KB）')
      }
      job.status = 'done'
      job.file = file
      return { ok: true, file, size: r.size, mirror: m.name }
    } catch (e) {
      fails.push(m.name + '：' + (e && e.message))
      try {
        fs.unlinkSync(file)
      } catch {}
    }
  }
  job.status = 'error'
  job.error = fails.join(' / ')
  return { ok: false, reason: job.error }
}

function progress() {
  return { ...job }
}

// 静默覆盖安装：先让本体退出，再让安装包自己跑（/S = 全默认静默装，保留用户数据）
function install(file) {
  const exe = file || job.file
  if (!exe || !fs.existsSync(exe)) return { ok: false, reason: '安装包不存在，请先下载' }
  const cmd = `timeout /t 2 >nul & start "" "${exe}" /S`
  try {
    spawn('cmd.exe', ['/c', cmd], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
  } catch (e) {
    return { ok: false, reason: e.message }
  }
  setTimeout(() => app.quit(), 700)
  return { ok: true, installing: true }
}

module.exports = { check, download, progress, install, MIRRORS }
