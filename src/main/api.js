const { app, shell } = require('electron')
const settings = require('./store/settings')
const history = require('./store/history')
const bookmarks = require('./store/bookmarks')
const downloads = require('./store/downloads')
const extensions = require('./extensions')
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
      return json({ ok: true })
    }

    case 'history/clear': {
      history.clear()
      return json({ ok: true })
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
        userData: app.getPath('userData')
      })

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

    default:
      return json({ error: 'unknown route: ' + route }, 404)
  }
}

module.exports = { handle }
