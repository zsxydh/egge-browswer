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

/* ================= 自绘弹窗 / 下拉 / 取色 =================
   内部页面里不用系统原生 alert/confirm/prompt/select/取色器，
   全部走这里的自绘组件，风格和外壳一致。            */

const UI = (() => {
  let mask = null

  function ensureMask() {
    if (mask) return mask
    mask = document.createElement('div')
    mask.className = 'uimask'
    mask.hidden = true
    document.body.appendChild(mask)
    return mask
  }

  function close() {
    if (!mask) return
    mask.hidden = true
    mask.innerHTML = ''
    mask.onclick = null
  }

  function dialog(opts) {
    const o = opts || {}
    return new Promise((resolve) => {
      const m = ensureMask()
      m.hidden = false
      m.innerHTML = ''

      const box = document.createElement('div')
      box.className = 'uibox'
      box.innerHTML =
        '<div class="uititle">' + esc(o.title || '提示') + '</div>' +
        '<div class="uitext">' + esc(o.text || '') + '</div>'

      let input = null
      if (o.input) {
        input = document.createElement('input')
        input.className = 'field uinput'
        input.type = o.password ? 'password' : 'text'
        input.value = o.value || ''
        input.placeholder = o.placeholder || ''
        box.appendChild(input)
      }

      const foot = document.createElement('div')
      foot.className = 'uifoot'

      const done = (val) => {
        close()
        resolve(val)
      }

      if (o.cancel !== false) {
        const cancel = document.createElement('button')
        cancel.className = 'btn ghost'
        cancel.textContent = o.cancelText || '取消'
        cancel.addEventListener('click', () => done(o.input ? null : false))
        foot.appendChild(cancel)
      }

      const ok = document.createElement('button')
      ok.className = 'btn primary'
      ok.textContent = o.okText || '确定'
      ok.addEventListener('click', () => done(o.input ? (input ? input.value : '') : true))
      foot.appendChild(ok)

      box.appendChild(foot)
      m.appendChild(box)

      m.onclick = (e) => {
        if (e.target === m && o.cancel !== false) done(o.input ? null : false)
      }

      box.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          ok.click()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          if (o.cancel !== false) done(o.input ? null : false)
          else done(true)
        }
      })

      setTimeout(() => {
        if (input) {
          input.focus()
          input.select()
        } else {
          ok.focus()
        }
      }, 30)
    })
  }

  const alert = (text, title) => dialog({ text, title: title || '提示', cancel: false })
  const confirm = (text, title) => dialog({ text, title: title || '确认一下', okText: '确定', cancelText: '取消' })
  const prompt = (text, value, title) => dialog({ text, title: title || '输入', input: true, value, okText: '确定' })

  /* ---- 下拉：原生 select 换成自绘菜单（值仍然写回原 select） ---- */
  function enhanceSelect(sel) {
    if (sel.__enhanced) return
    sel.__enhanced = true

    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'field uselect'
    const label = document.createElement('span')
    label.className = 'ulabel'
    const caret = document.createElement('span')
    caret.className = 'ucaret'
    caret.textContent = '▾'
    btn.appendChild(label)
    btn.appendChild(caret)

    const sync = () => {
      const opt = sel.options[sel.selectedIndex]
      label.textContent = opt ? opt.textContent : '请选择'
    }
    sync()

    sel.style.display = 'none'
    sel.parentNode.insertBefore(btn, sel.nextSibling)

    let menu = null
    const onDoc = (e) => {
      if (menu && !menu.contains(e.target) && e.target !== btn) closeMenu()
    }
    function closeMenu() {
      if (menu && menu.parentNode) menu.parentNode.removeChild(menu)
      menu = null
      document.removeEventListener('mousedown', onDoc, true)
    }

    btn.addEventListener('click', () => {
      if (menu) return closeMenu()
      const box = document.createElement('div')
      box.className = 'umenu'
      for (const opt of sel.options) {
        const row = document.createElement('div')
        row.className = 'umenu-row' + (opt.value === sel.value ? ' on' : '')
        row.textContent = opt.textContent
        row.addEventListener('click', () => {
          sel.value = opt.value
          sync()
          closeMenu()
          sel.dispatchEvent(new Event('change', { bubbles: true }))
        })
        box.appendChild(row)
      }
      document.body.appendChild(box)
      const r = btn.getBoundingClientRect()
      const h = box.offsetHeight
      const top = r.bottom + 6 + h > window.innerHeight ? r.top - h - 6 : r.bottom + 6
      box.style.top = Math.max(8, top) + 'px'
      box.style.left = Math.max(8, Math.min(r.left, window.innerWidth - box.offsetWidth - 8)) + 'px'
      box.style.minWidth = r.width + 'px'
      menu = box
      setTimeout(() => document.addEventListener('mousedown', onDoc, true), 0)
    })

    sel.__syncLabel = sync
  }

  function enhanceSelects() {
    document.querySelectorAll('select.field').forEach(enhanceSelect)
  }

  /* ---- 取色：原生取色器换成色板 + hex 输入 ---- */
  const SWATCHES = [
    '#FFE168', '#F5C518', '#FFB6C1', '#FF9AA2', '#8FD3F4', '#7FC8F8',
    '#A8E6CF', '#7FD1AE', '#C4A2F5', '#F7A072', '#FFFDF5', '#4A3F35'
  ]

  function enhanceColor(input) {
    if (input.__enhanced) return
    input.__enhanced = true

    const wrap = document.createElement('span')
    wrap.className = 'ucolor'
    const swatch = document.createElement('span')
    swatch.className = 'ucolor-swatch'
    const hex = document.createElement('span')
    hex.className = 'ucolor-hex'
    wrap.appendChild(swatch)
    wrap.appendChild(hex)

    input.style.display = 'none'
    input.parentNode.insertBefore(wrap, input.nextSibling)

    const sync = () => {
      swatch.style.background = input.value
      hex.textContent = String(input.value || '').toUpperCase()
    }
    sync()
    input.__sync = sync

    let pop = null
    const onDoc = (e) => {
      if (pop && !pop.contains(e.target) && !wrap.contains(e.target)) closePop()
    }
    function closePop() {
      if (pop && pop.parentNode) pop.parentNode.removeChild(pop)
      pop = null
      document.removeEventListener('mousedown', onDoc, true)
    }

    wrap.addEventListener('click', () => {
      if (pop) return closePop()
      const box = document.createElement('div')
      box.className = 'umenu upop'

      const grid = document.createElement('div')
      grid.className = 'ugrid'
      for (const c of SWATCHES) {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'uswatch'
        b.style.background = c
        b.addEventListener('click', () => {
          input.value = c
          sync()
          input.dispatchEvent(new Event('input', { bubbles: true }))
          input.dispatchEvent(new Event('change', { bubbles: true }))
          closePop()
        })
        grid.appendChild(b)
      }
      box.appendChild(grid)

      const row = document.createElement('div')
      row.className = 'uhexrow'
      const text = document.createElement('input')
      text.className = 'field'
      text.value = String(input.value || '').toUpperCase()
      text.maxLength = 7
      const apply = () => {
        const v = text.value.trim()
        if (/^#[0-9a-f]{6}$/i.test(v)) {
          input.value = v.toLowerCase()
          sync()
          input.dispatchEvent(new Event('input', { bubbles: true }))
          input.dispatchEvent(new Event('change', { bubbles: true }))
          closePop()
        }
      }
      text.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          apply()
        }
      })
      const okBtn = document.createElement('button')
      okBtn.type = 'button'
      okBtn.className = 'btn sm primary'
      okBtn.textContent = '用这个'
      okBtn.addEventListener('click', apply)
      row.appendChild(text)
      row.appendChild(okBtn)
      box.appendChild(row)

      document.body.appendChild(box)
      const r = wrap.getBoundingClientRect()
      box.style.top = Math.max(8, Math.min(window.innerHeight - box.offsetHeight - 8, r.bottom + 6)) + 'px'
      box.style.left = Math.max(8, Math.min(r.left, window.innerWidth - box.offsetWidth - 8)) + 'px'
      pop = box
      setTimeout(() => {
        document.addEventListener('mousedown', onDoc, true)
        text.focus()
        text.select()
      }, 0)
    })
  }

  function enhanceColors() {
    document.querySelectorAll('input[type="color"]').forEach(enhanceColor)
  }

  function enhanceAll() {
    enhanceSelects()
    enhanceColors()
  }

  return { alert, confirm, prompt, dialog, enhanceAll, enhanceSelects, enhanceColors, close }
})()

window.ui = UI

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => UI.enhanceAll())
} else {
  UI.enhanceAll()
}