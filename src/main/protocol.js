const { protocol, app, session } = require('electron')
const fs = require('fs')
const path = require('path')
const icons = require('./icons')

const RENDERER = path.join(app.getAppPath(), 'src', 'renderer')
const PAGES = path.join(RENDERER, 'pages')
const ASSETS = icons.ASSETS

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm'
}

function registerSchemes() {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'eggy',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
        bypassCSP: false,
        allowServiceWorkers: false
      }
    }
  ])
}

function fileResponse(file) {
  try {
    const st = fs.statSync(file)
    if (!st.isFile()) return new Response('Not found', { status: 404 })
    const buf = fs.readFileSync(file)
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'cache-control': 'no-store'
      }
    })
  } catch {
    return new Response('Not found: ' + path.basename(file), { status: 404 })
  }
}

function safeJoin(root, rel) {
  const target = path.resolve(root, '.' + (rel.startsWith('/') ? rel : '/' + rel))
  if (!target.startsWith(path.resolve(root))) return null
  return target
}

function makeHandler(api) {
  return async (request) => {
    let url
    try {
      url = new URL(request.url)
    } catch {
      return new Response('Bad request', { status: 400 })
    }
    const p = decodeURIComponent(url.pathname)

    try {
      if (p.startsWith('/api/')) return await api(p.slice(5), url, request)

      if (p.startsWith('/exticon/')) {
        const id = p.slice(9).replace(/[^a-z0-9]/gi, '')
        const file = require('./extensions').iconFile(id)
        if (file) return fileResponse(file)
        return new Response(icons.fallbackSvg('extension'), {
          headers: { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' }
        })
      }

      if (p.startsWith('/icon/')) {
        let rest = p.slice(6).toLowerCase()
        // /icon/plain/xxx：强制用内置矢量线稿（小尺寸位置用，别把 3D 圆片缩成一个色点）
        let plain = false
        if (rest.startsWith('plain/')) {
          plain = true
          rest = rest.slice(6)
        }
        const name = rest.replace(/[^a-z0-9_-]/g, '')
        if (name === 'logo') {
          const logo = path.join(ASSETS, 'logo', 'logo.png')
          if (fs.existsSync(logo)) return fileResponse(logo)
          return new Response(icons.logoSvg(), {
            headers: { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' }
          })
        }
        if (plain) {
          return new Response(icons.plainSvg(name), {
            headers: { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' }
          })
        }
        const file = icons.getIconPath(name)
        if (file) return fileResponse(file)
        return new Response(icons.fallbackSvg(name), {
          headers: { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' }
        })
      }

      if (p.startsWith('/asset/')) {
        const target = safeJoin(ASSETS, p.slice(7))
        return target ? fileResponse(target) : new Response('Forbidden', { status: 403 })
      }

      const host = (url.hostname || '').toLowerCase()
      if (host === 'app' || host === '') {
        const target = safeJoin(RENDERER, p === '/' ? '/shell/index.html' : p)
        return target ? fileResponse(target) : new Response('Forbidden', { status: 403 })
      }

      // eggy://newtab / eggy://settings 之类：内部页面
      const rel = p === '/' || p === '' ? '/' + host + '.html' : p

      // 页内链接写成 /about.html 时会被解析成 eggy://<当前host>/about.html，
      // 不去纠正的话地址栏会越叠越长（比如 eggy://passwords/settings.html）。
      // 这里统一跳到规范地址 eggy://about/
      const m = /^\/([A-Za-z0-9_-]+)\.html$/.exec(rel)
      if (m && m[1].toLowerCase() !== host) {
        return Response.redirect('eggy://' + m[1].toLowerCase() + '/', 302)
      }

      const target = safeJoin(PAGES, rel)
      return target ? fileResponse(target) : new Response('Forbidden', { status: 403 })
    } catch (e) {
      return new Response('Protocol error: ' + e.message, { status: 500 })
    }
  }
}

function registerProtocol(api) {
  const handler = makeHandler(api)
  // 协议处理器是按 session 注册的：默认 session 给外壳用，
  // 独立的 persist 分区给标签页用，无痕分区也要一份，否则标签页加载不了 eggy://
  protocol.handle('eggy', handler)
  for (const partition of ['persist:eggy', 'incognito-eggy']) {
    try {
      const ses = session.fromPartition(partition)
      if (ses && ses.protocol) ses.protocol.handle('eggy', handler)
    } catch (e) {
      console.error('[protocol] partition register failed', partition, e.message)
    }
  }
}

module.exports = { registerSchemes, registerProtocol, RENDERER, PAGES, ASSETS }
