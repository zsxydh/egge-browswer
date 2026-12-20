// 给所有页面（含外壳、内部页、网页）注入蛋仔滚动条
// 图片转成 data URL 内联，避免 https 站点的 CSP 把 eggy:// 资源挡掉
const fs = require('fs')
const path = require('path')
const { app } = require('electron')

let css = null

function build() {
  const dir = path.join(app.getAppPath(), 'assets', 'scroll')
  try {
    const base = fs.readFileSync(path.join(dir, 'eggy-scroll.css'), 'utf8')
    const dataUrl = (f) =>
      'data:image/png;base64,' + fs.readFileSync(path.join(dir, f)).toString('base64')
    css = base
      .replace('var(--eggy-fish, none)', `url("${dataUrl('fish.png')}")`)
      .replace('var(--eggy-fish-h, none)', `url("${dataUrl('fish-h.png')}")`)
      .replace(/var\(--eggy-egg-up, none\)/g, `url("${dataUrl('egg-up.png')}")`)
      .replace(/var\(--eggy-egg-down, none\)/g, `url("${dataUrl('egg-down.png')}")`)
  } catch (e) {
    console.warn('[scrollbar]', e.message)
    css = null
  }
  return css
}

function apply(wc) {
  if (!wc || wc.isDestroyed()) return
  if (!css) build()
  if (!css) return
  try {
    wc.insertCSS(css, { cssOrigin: 'user' }).catch(() => {})
  } catch {}
}

function reloadAsset() {
  css = null
}

function register() {
  app.on('web-contents-created', (e, wc) => {
    wc.on('did-finish-load', () => apply(wc))
  })
}

module.exports = { apply, register, reloadAsset }
