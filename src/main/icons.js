const fs = require('fs')
const path = require('path')
const { app } = require('electron')
const { getTheme } = require('./store/settings')

const ASSETS = path.join(app.getAppPath(), 'assets')
const UI_DIR = path.join(ASSETS, 'ui')
const STAGING_DIR = path.join(app.getAppPath(), 'icons')
const EXT_ORDER = ['.svg', '.png', '.webp', '.gif', '.jpg', '.jpeg']

// 中文文件名 → 内部名字。命名用中文或英文都认
const ALIASES = {
  back: ['后退', '返回', '上一页'],
  forward: ['前进', '下一页'],
  reload: ['刷新', '重新加载'],
  stop: ['停止', '取消'],
  home: ['主页', '首页', '房子'],
  close: ['关闭', '叉'],
  minimize: ['最小化'],
  maximize: ['最大化'],
  restore: ['还原'],
  newtab: ['新建', '新建标签页', '加号'],
  menu: ['菜单', '汉堡菜单'],
  more: ['更多', '省略号'],
  search: ['搜索', '放大镜'],
  star: ['收藏', '星标', '星星'],
  'star-filled': ['已收藏', '已加星'],
  bookmark: ['书签'],
  history: ['历史', '历史记录', '时钟'],
  download: ['下载'],
  extension: ['扩展', '插件', '拼图'],
  lock: ['锁', '安全', '加密'],
  globe: ['地球', '网址', '全球'],
  private: ['无痕', '隐身'],
  mute: ['静音'],
  sound: ['音量', '有声'],
  settings: ['设置', '齿轮'],
  pin: ['固定', '图钉'],
  trash: ['删除', '垃圾桶'],
  folder: ['文件夹'],
  image: ['图片', '照片'],
  copy: ['复制'],
  external: ['外部打开', '新窗口'],
  shield: ['安全防护', '盾牌', '盾'],
  plus: ['加号'],
  minus: ['减号'],
  eye: ['显示', '眼睛'],
  egg: ['蛋', '蛋仔'],
  'egg-green': ['蛋仔绿', '绿蛋'],
  clean: ['清理', '清扫', '魔法棒'],
  help: ['帮助', '问号'],
  music: ['音乐', '歌'],
  page: ['页面', '文档', '文件'],
  crash: ['崩溃', '错误', '故障'],
  terminal: ['终端', '命令行', '开发者工具', 'devtools'],
  calculator: ['计算器'],
  cut: ['剪切', '剪刀'],
  fan: ['风扇', '性能', '加速'],
  screen: ['屏幕', '清理缓存'],
  palette: ['调色板', '主题', '外观'],
  keyboard: ['键盘', '快捷键'],
  info: ['信息', '关于'],
  'copy-alt': ['复制2']
}

let map = null

function scan() {
  map = new Map()
  // 优先级：assets/ui 正式目录 > 项目根 icons/ 暂存目录
  for (const dir of [UI_DIR, STAGING_DIR]) {
    let files = []
    try {
      files = fs.readdirSync(dir)
    } catch {
      continue
    }
    for (const f of files) {
      const lower = f.toLowerCase()
      const ext = path.extname(lower)
      if (!EXT_ORDER.includes(ext)) continue
      const base = f.slice(0, -ext.length)
      const m = /^([01])-(.+)$/.exec(base)
      const variant = m ? m[1] : '0'
      const name = (m ? m[2] : base).toLowerCase()
      const key = variant + ':' + name
      if (!map.has(key)) map.set(key, path.join(dir, f))
    }
  }
  return map
}

function ensure() {
  if (!map) scan()
  return map
}

function refresh() {
  scan()
}

function candidates(name) {
  const list = [name]
  const alias = ALIASES[name]
  if (alias) for (const a of alias) list.push(a)
  return list
}

function lookup(name) {
  const variant = (getTheme().icon && getTheme().icon.prefer) === 'color' ? '1' : '0'
  const order = variant === '1' ? ['1', '0'] : ['0', '1']
  const m = ensure()
  for (const v of order) {
    for (const n of candidates(name)) {
      const hit = m.get(v + ':' + n.toLowerCase())
      if (hit) return hit
    }
  }
  return null
}

function getIconPath(name) {
  if (!name) return null
  const hit = lookup(name)
  if (hit) return hit
  // 没命中就重扫一次，方便往目录里热塞图标
  refresh()
  return lookup(name)
}

const PATHS = {
  back: '<path d="M15 4.5 7.5 12 15 19.5"/>',
  forward: '<path d="M9 4.5 16.5 12 9 19.5"/>',
  reload: '<path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20 3.5V8h-4.5"/>',
  stop: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  home: '<path d="M4 11.2 12 4l8 7.2V20h-5.6v-5.2h-4.8V20H4z"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  minimize: '<path d="M5 12h14"/>',
  maximize: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  restore: '<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 5.5H6.5A1 1 0 0 0 5.5 6.5V16"/>',
  newtab: '<path d="M12 5v14M5 12h14"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  more: '<circle cx="6" cy="12" r="1.4" fill="#4A3F35" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="#4A3F35" stroke="none"/><circle cx="18" cy="12" r="1.4" fill="#4A3F35" stroke="none"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5 20 20"/>',
  star: '<path d="M12 3.8l2.6 5.3 5.8.9-4.2 4.1 1 5.8L12 17.2 6.8 19.9l1-5.8-4.2-4.1 5.8-.9z"/>',
  'star-filled': '<path d="M12 3.8l2.6 5.3 5.8.9-4.2 4.1 1 5.8L12 17.2 6.8 19.9l1-5.8-4.2-4.1 5.8-.9z" fill="#F5C518" stroke="#F5C518"/>',
  bookmark: '<path d="M6.5 3.5h11v17l-5.5-3.9-5.5 3.9z"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3 3.5V9h5.5"/><path d="M12 7.5V12l3.2 2"/>',
  download: '<path d="M12 4v10.5"/><path d="M7.8 10.5 12 14.7l4.2-4.2"/><path d="M4.5 17.5v2.5h15v-2.5"/>',
  extension: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M12 7.5v3M12 13.5v3M7.5 12h3M13.5 12h3"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2.6"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  globe: '<circle cx="12" cy="12" r="8.2"/><path d="M3.8 12h16.4"/><path d="M12 3.8c2.4 2.4 3.6 5.2 3.6 8.2s-1.2 5.8-3.6 8.2c-2.4-2.4-3.6-5.2-3.6-8.2S9.6 6.2 12 3.8z"/>',
  private: '<circle cx="12" cy="12" r="8.2"/><path d="M6.2 6.2l11.6 11.6"/>',
  mute: '<path d="M4.5 9.5h3l4-3.2v11.4l-4-3.2h-3z"/><path d="M15.5 9.5l4 4M19.5 9.5l-4 4"/>',
  sound: '<path d="M4.5 9.5h3l4-3.2v11.4l-4-3.2h-3z"/><path d="M15 9.2a4 4 0 0 1 0 5.6"/><path d="M17.5 6.8a7.6 7.6 0 0 1 0 10.4"/>',
  settings: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M18 6l-1.6 1.6M7.6 16.4 6 18"/>',
  pin: '<path d="M9 4h6l-1 5 3 3v2H7v-2l3-3z"/><path d="M12 14v6"/>',
  trash: '<path d="M5 7h14"/><path d="M9 7V4.8h6V7"/><path d="M7 7l1 12.5h8L17 7"/>',
  folder: '<path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h3.2l2 2.4h7.8a2 2 0 0 1 2 2v8.6a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2z"/>',
  image: '<rect x="4" y="5" width="16" height="14" rx="2.6"/><circle cx="9" cy="10" r="1.4"/><path d="M5 17l4.5-4.5 3 3L16 12l4 4.5"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.2"/><path d="M16 5.5H6.5A1 1 0 0 0 5.5 6.5V16"/>',
  external: '<path d="M14 4.5h5.5V10"/><path d="M19.5 4.5 11 13"/><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
  shield: '<path d="M12 3.5 19 6v6c0 4.2-3 7.4-7 8.5-4-1.1-7-4.3-7-8.5V6z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  eye: '<path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  egg: '<path d="M12 3.5c3.4 0 6.2 4.7 6.2 9.1a6.2 6.2 0 0 1-12.4 0C5.8 8.2 8.6 3.5 12 3.5z"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.6 0 2.2-.9 2.2-1.9 0-1.1-.8-1.6-.8-2.4 0-.8.7-1.4 1.6-1.4h1.6A3.9 3.9 0 0 0 20.5 11c0-4.2-3.8-7.5-8.5-7.5z"/><circle cx="8" cy="10" r="1.3" fill="#4A3F35" stroke="none"/><circle cx="12" cy="7.6" r="1.3" fill="#4A3F35" stroke="none"/><circle cx="16" cy="10" r="1.3" fill="#4A3F35" stroke="none"/>',
  keyboard: '<rect x="2.8" y="6.5" width="18.4" height="11" rx="2.6"/><path d="M6.5 10h.01M9.5 10h.01M12.5 10h.01M15.5 10h.01M18 10h.01M6.5 13h.01M18 13h.01"/><path d="M9 15h6"/>',
  info: '<circle cx="12" cy="12" r="8.2"/><path d="M12 10.6v6"/><circle cx="12" cy="7.6" r="1.1" fill="#4A3F35" stroke="none"/>'
}

function fallbackSvg(name) {
  const inner = (PATHS[name] || PATHS.globe).replace(/fill="#4A3F35"/g, 'fill="#FFFFFF"')
  // 图标包里没有的用途（锁/齿轮/键盘/调色板等）也用同样的 3D 圆片底，
  // 不然菜单里一半彩色圆片、一半线稿，看着像图标坏了。
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs><radialGradient id="chip" cx="34%" cy="26%" r="80%">
    <stop offset="0" stop-color="#FFD86B"/><stop offset="0.55" stop-color="#FBB63C"/><stop offset="1" stop-color="#EF9C22"/>
  </radialGradient></defs>
  <circle cx="32" cy="32" r="31" fill="url(#chip)"/>
  <circle cx="32" cy="32" r="29" fill="none" stroke="#FFFFFF" stroke-opacity="0.5" stroke-width="2"/>
  <ellipse cx="24" cy="18" rx="11" ry="6" fill="#FFFFFF" opacity="0.28"/>
  <g transform="translate(14 14) scale(1.5)" fill="none" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${inner}</g>
</svg>`
}

// 小尺寸位置（地址栏锁、查找栏箭头、标签叉）用的纯线稿，跟随深棕描边
function plainSvg(name) {
  const inner = PATHS[name] || PATHS.globe
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#4A3F35" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`
}

function logoSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <ellipse cx="32" cy="34" rx="22" ry="26" fill="#FFE168"/>
  <ellipse cx="24" cy="26" rx="7" ry="9" fill="#FFFDF5" opacity="0.55"/>
  <circle cx="24" cy="38" r="3.2" fill="#4A3F35"/>
  <circle cx="40" cy="38" r="3.2" fill="#4A3F35"/>
  <circle cx="23" cy="37" r="1.1" fill="#FFF"/>
  <circle cx="39" cy="37" r="1.1" fill="#FFF"/>
  <path d="M27 46q5 4 10 0" fill="none" stroke="#4A3F35" stroke-width="2.4" stroke-linecap="round"/>
  <circle cx="18" cy="44" r="2.6" fill="#FFB6C1" opacity="0.8"/>
  <circle cx="46" cy="44" r="2.6" fill="#FFB6C1" opacity="0.8"/>
</svg>`
}

module.exports = { ASSETS, UI_DIR, getIconPath, fallbackSvg, plainSvg, logoSvg, refresh }
