const { app, shell, clipboard } = require('electron')
const settings = require('./store/settings')
const history = require('./store/history')
const bookmarks = require('./store/bookmarks')
const downloads = require('./store/downloads')
const extensions = require('./extensions')
const privacy = require('./privacy')
const vault = require('./vault')
const { getSession } = require('./session')
const { getProvider } = require('./sync')

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    }
  })
}

async function readBody(req) {
  try {
    const text = await req.text()
    return text ? JSON.parse(text) : {}
  } catch {
    return {}
  }
}

// 检查更新走主进程：渲染进程直接 fetch api.github.com 会被 CORS 拦掉，看起来就像按钮没反应
const https = require('https')
const REPO_RELEASES = 'https://api.github.com/repos/zsxydh/egge-browswer/releases/latest'

function checkUpdate() {
  return new Promise((resolve) => {
    const req = https.get(
      REPO_RELEASES,
      { headers: { 'user-agent': 'Eggy', accept: 'application/vnd.github+json' }, timeout: 7000 },
      (r) => {
        let buf = ''
        r.on('data', (d) => (buf += d))
        r.on('end', () => {
          if (r.statusCode === 404) return resolve({ ok: false, reason: 'no-release' })
          if (r.statusCode !== 200) return resolve({ ok: false, reason: 'HTTP ' + r.statusCode })
          try {
            const j = JSON.parse(buf)
            resolve({
              ok: true,
              latest: String(j.tag_name || '').replace(/^v/, ''),
              publishedAt: j.published_at || null,
              url: j.html_url || null
            })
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

async function handle(route, url, request) {
  const q = url.searchParams
  const body = request.method === 'POST' ? await readBody(request) : {}
  const { scheduleState, getTabs } = require('./window')

  switch (route) {
    case 'theme':
      return json(settings.getTheme())

    case 'settings':
      return json(settings.getSettings())

    case 'settings/set': {
      settings.setSettings(body || {})
      scheduleState()
      return json(settings.getSettings())
    }

    case 'history': {
      const list = history.query(q.get('q') || '', Number(q.get('limit')) || 300)
      return json({ items: list, total: history.count() })
    }

    case 'history/remove': {
      const n = history.removeItem ? history.removeItem(body.id) : 0
      return json({ ok: true, removed: n })
    }

    case 'history/clear': {
      history.clear()
      return json({ ok: true })
    }

    case 'history/sites': {
      return json({ items: history.sites ? history.sites(Number(q.get('limit')) || 40) : [] })
    }

    case 'bookmarks':
      return json(bookmarks.list())

    case 'bookmarks/add': {
      const item = bookmarks.add(body)
      scheduleState()
      return json({ ok: !!item, item })
    }

    case 'bookmarks/remove': {
      const ok = bookmarks.remove(body.id)
      scheduleState()
      return json({ ok })
    }

    case 'bookmarks/reorder': {
      bookmarks.reorder(body.ids || [])
      scheduleState()
      return json({ ok: true })
    }

    case 'downloads':
      return json(downloads.list())

    case 'downloads/open': {
      const d = downloads.get(body.id)
      if (d && d.savePath) shell.openPath(d.savePath)
      return json({ ok: !!d })
    }

    case 'downloads/show': {
      const d = downloads.get(body.id)
      if (d && d.savePath) shell.showItemInFolder(d.savePath)
      return json({ ok: !!d })
    }

    case 'downloads/remove': {
      return json({ ok: downloads.remove(body.id) })
    }

    case 'downloads/clear': {
      downloads.clearFinished()
      return json({ ok: true })
    }

    case 'extensions':
      return json({ items: extensions.list(getSession()), dir: extensions.extRoot() })

    case 'extensions/install': {
      const res = await extensions.installFromFolder(getSession())
      return json(res)
    }

    case 'extensions/remove':
      return json({ ok: extensions.remove(getSession(), body.id) })

    case 'sync/status': {
      const provider = getProvider()
      const status = await provider.getStatus()
      return json(status)
    }

    case 'sync/login': {
      const provider = getProvider()
      try {
        const user = await provider.login(body)
        return json({ ok: true, user })
      } catch (e) {
        return json({ ok: false, error: e.message }, 200)
      }
    }

    case 'sync/logout': {
      await getProvider().logout()
      return json({ ok: true })
    }

    case 'about':
      return json({
        app: app.getVersion(),
        name: 'Eggy',
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
        platform: process.platform,
        userData: app.getPath('userData'),
        repo: 'https://github.com/zsxydh/egge-browswer'
      })

    case 'vault/status':
      return json(vault.status())

    case 'vault/create': {
      const res = vault.create(body.master)
      return json(res)
    }

    case 'vault/unlock': {
      const res = vault.unlock(body.master)
      return json(res)
    }

    case 'vault/lock':
      return json(vault.lock())

    case 'vault/list': {
      try {
        return json({ ok: true, items: vault.list() })
      } catch (e) {
        return json({ ok: false, error: e.message, items: [] })
      }
    }

    case 'vault/save': {
      try {
        return json(vault.save(body))
      } catch (e) {
        return json({ ok: false, error: e.message })
      }
    }

    case 'vault/remove': {
      try {
        return json(vault.remove(body.id))
      } catch (e) {
        return json({ ok: false, error: e.message })
      }
    }

    case 'vault/reveal': {
      try {
        const res = vault.reveal(body.id)
        if (res.ok && body.copy) clipboard.writeText(res.pass)
        return json(res)
      } catch (e) {
        return json({ ok: false, error: e.message })
      }
    }

    case 'vault/master': {
      try {
        return json(vault.changeMaster(body.old, body.next))
      } catch (e) {
        return json({ ok: false, error: e.message })
      }
    }

    case 'privacy/stats':
      return json(await privacy.stats(getSession()))

    case 'privacy/clear': {
      const res = await privacy.clear(getSession(), body.kinds)
      scheduleState()
      return json(res)
    }

    case 'privacy/permissions':
      return json({
        allowed: Array.from(require('./session').ALLOWED_PERMISSIONS),
        log: require('./session').permissionLog(),
        rules: settings.getSetting('permissionRules') || {}
      })

    case 'privacy/rule': {
      const rules = require('./session').setRule(body.origin, body.permission, body.allowed)
      return json({ ok: true, rules })
    }

    case 'privacy/rulesClear': {
      require('./session').clearPermissions()
      return json({ ok: true })
    }

    case 'theme/set': {
      const theme = settings.setUserTheme(body || {})
      scheduleState()
      return json(theme)
    }

    case 'theme/reset': {
      const theme = settings.setUserTheme(null)
      scheduleState()
      return json(theme)
    }

    case 'engines/set': {
      settings.setSettings({ searchEngines: body.engines || {} })
      scheduleState()
      return json(settings.getSettings())
    }

    case 'shortcuts':
      return json({ items: require('./shortcuts').list() })

    case 'extensions/toolbar':
      return json({ items: extensions.toolbar(getSession()) })

    case 'extensions/popup': {
      const res = extensions.openPopup(body.id, body.anchor)
      return json(res)
    }

    case 'window/newIncognito': {
      const w = require('./window')
      w.createIncognitoWindow(body.url)
      return json({ ok: true })
    }

    case 'window/minimize':
    case 'window/maximize':
    case 'window/close': {
      const w = require('./window')
      const rec = w.current()
      if (!rec) return json({ ok: false, error: 'no window' })
      if (route === 'window/minimize') w.minimize(rec)
      else if (route === 'window/maximize') w.toggleMaximize(rec)
      else w.closeWindow(rec)
      return json({ ok: true })
    }

    case 'tabs/open': {
      const tabs = getTabs()
      if (tabs && body.url) tabs.create({ url: body.url, activate: true })
      return json({ ok: true })
    }

    case 'window/openExternal': {
      if (body.url) shell.openExternal(body.url)
      return json({ ok: true })
    }

    case 'window/openFolder': {
      if (body.path) shell.openPath(body.path)
      return json({ ok: true })
    }

    case 'update/check':
      return json(await checkUpdate())

    default:
      return json({ error: 'unknown route: ' + route }, 404)
  }
}

module.exports = { handle }
