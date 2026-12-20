async function apiGet(path) {
  const res = await fetch('/api/' + path)
  return res.json()
}

async function apiPost(path, body) {
  const res = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {})
  })
  return res.json()
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (m) => {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]
  })
}

function pad2(n) {
  return n < 10 ? '0' + n : '' + n
}

function fmtTime(ts) {
  const d = new Date(ts)
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes())
}

function fmtDate(ts) {
  const d = new Date(ts)
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
}

function fmtDay(ts) {
  const d = new Date(ts)
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  if (sameDay) return '今天'
  const y = new Date(now.getTime() - 86400000)
  if (d.toDateString() === y.toDateString()) return '昨天'
  return fmtDate(ts)
}

function fmtSize(bytes) {
  if (!bytes) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let i = 0
  let n = bytes
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i++
  }
  return (i === 0 ? n : n.toFixed(1)) + ' ' + units[i]
}

function palette(seed) {
  const colors = ['#F5C518', '#FF9AA2', '#7FC8F8', '#7FD1AE', '#C4A2F5', '#F7A072', '#6FD3D3', '#E58BB5']
  let h = 0
  const s = String(seed || '')
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973
  return colors[h % colors.length]
}

function letterOf(text) {
  const s = String(text || '?').replace(/^https?:\/\/(www\.)?/, '')
  return s.slice(0, 1).toUpperCase() || '?'
}

async function applyThemeVars() {
  try {
    const theme = await apiGet('theme')
    const c = (theme && theme.color) || {}
    const r = document.documentElement.style
    for (const k in c) r.setProperty('--' + k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), c[k])
    if (theme && theme.radius) {
      r.setProperty('--r-card', (theme.radius.card || 18) + 'px')
      r.setProperty('--r-control', (theme.radius.control || 14) + 'px')
    }
  } catch {}
}

applyThemeVars()
