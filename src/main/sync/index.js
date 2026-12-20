const { LocalSync } = require('./local')
const { CloudSync } = require('./cloud')

let instance = null

function getProvider(config) {
  if (instance) return instance
  const cloud = new CloudSync(config || {})
  instance = cloud.enabled ? cloud : new LocalSync()
  return instance
}

function resetProvider() {
  instance = null
}

module.exports = { getProvider, resetProvider }
