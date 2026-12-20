const { SyncProvider } = require('./provider')

/**
 * 预留：接 Cloudflare Workers + D1 + KV + R2。
 * 接口和 LocalSync 完全一致，接上后外壳 UI 不需要改动。
 *
 * 约定：
 *   POST /auth/register  { email, pwdHash, kdfSalt }
 *   POST /auth/login     { email, pwdHash } -> { token }
 *   GET  /sync/pull?cursor=   -> { items, cursor }
 *   POST /sync/push      { items }  -> { applied, conflicts }
 *
 * 密码与密码库永远以密文上传，服务端只做搬运，不做解密。
 */
class CloudSync extends SyncProvider {
  constructor(config = {}) {
    super()
    this.config = config
  }

  get enabled() {
    return !!this.config.baseUrl
  }

  async getStatus() {
    return {
      loggedIn: false,
      cloud: true,
      user: null,
      provider: 'cloud',
      ready: this.enabled,
      note: this.enabled ? '云同步已配置' : '云同步未部署（预留位）'
    }
  }

  async login() {
    throw new Error('云同步服务尚未部署')
  }
}

module.exports = { CloudSync }
