const { session } = require('electron')
const history = require('./store/history')
const downloads = require('./store/downloads')
const vault = require('./vault')

const STORAGE_KINDS = {
  cookies: ['cookies'],
  storage: [
    'localstorage',
    'indexdb',
    'websql',
    'shadercache',
    'serviceworkers',
    'cachestorage',
    'filesystem'
  ]
}

const LABELS = {
  cache: '缓存文件',
  cookies: 'Cookie 与登录状态',
  storage: '网站本地数据',
  history: '浏览历史',
  downloads: '下载记录',
  vault: '密码库'
}

async function stats(ses) {
  let cache = 0
  try {
    cache = ses ? await ses.getCacheSize() : 0
  } catch {}
  return {
    cache,
    history: history.count(),
    downloads: downloads.list().length,
    vault: vault.status()
  }
}

async function clear(ses, kinds) {
  const done = []
  const list = Array.isArray(kinds) ? kinds : []
  for (const kind of list) {
    try {
      if (kind === 'cache' && ses) {
        await ses.clearCache()
        await ses.clearHostResolverCache().catch(() => {})
        done.push(kind)
      } else if (STORAGE_KINDS[kind] && ses) {
        await ses.clearStorageData({ storages: STORAGE_KINDS[kind] })
        done.push(kind)
      } else if (kind === 'history') {
        history.clear()
        done.push(kind)
      } else if (kind === 'downloads') {
        for (const d of downloads.list()) downloads.remove(d.id)
        done.push(kind)
      } else if (kind === 'vault') {
        vault.destroy()
        done.push(kind)
      }
    } catch (e) {
      console.error('[privacy] clear', kind, e.message)
    }
  }
  return { ok: true, done, labels: done.map((k) => LABELS[k] || k) }
}

module.exports = { stats, clear, LABELS }
