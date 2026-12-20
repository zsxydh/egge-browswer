class SyncProvider {
  async getStatus() {
    return { loggedIn: false, cloud: false, user: null, provider: 'none' }
  }

  async login() {
    throw new Error('当前同步实现不支持登录')
  }

  async logout() {
    return true
  }

  async pull() {
    return { items: [], cursor: 0 }
  }

  async push(changes) {
    return { applied: changes || [], conflicts: [] }
  }

  on() {}
}

module.exports = { SyncProvider }
