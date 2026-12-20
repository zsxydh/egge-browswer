const fs = require('fs')
const path = require('path')
const { app } = require('electron')
const { SyncProvider } = require('./provider')

let file = ''
let cached = undefined

function storageFile() {
  if (!file) file = path.join(app.getPath('userData'), 'account.json')
  return file
}

function read() {
  if (cached !== undefined) return cached
  try {
    cached = JSON.parse(fs.readFileSync(storageFile(), 'utf8'))
  } catch {
    cached = null
  }
  return cached
}

function write(user) {
  cached = user
  try {
    fs.writeFileSync(storageFile(), JSON.stringify(user, null, 2), 'utf8')
  } catch (e) {
    console.error('[account] save failed', e.message)
  }
}

class LocalSync extends SyncProvider {
  async getStatus() {
    const user = read()
    return {
      loggedIn: !!user,
      cloud: false,
      user,
      provider: 'local',
      note: '本机账户：数据只存在这台电脑，云同步未开启'
    }
  }

  async login(cred = {}) {
    const name = (cred.name || '').trim()
    if (!name) throw new Error('昵称不能为空')
    const user = {
      id: 'local-' + Buffer.from(name).toString('hex').slice(0, 12),
      name,
      avatar: null,
      createdAt: Date.now(),
      cloud: false
    }
    write(user)
    return user
  }

  async logout() {
    write(null)
    return true
  }

  async pull() {
    return { items: [], cursor: 0 }
  }

  async push(changes) {
    return { applied: changes || [], conflicts: [] }
  }
}

module.exports = { LocalSync }
