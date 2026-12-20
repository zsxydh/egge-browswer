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

/* ---------- 蛋仔：悬停上抬 + 点击动作 ---------- */
// 有序列帧（assets/mascot/anim/<id>/0.png 起）就自动播帧，
// 没有就用 CSS 动作 + 星星 + 说话气泡，先能用起来
const MASCOT_LINES = [
  '嗨！今天也来逛逛？',
  '我在这儿，页面就在～',
  '点点我，我会跳的！',
  '要不要去蛋仔岛看看？',
  '别急，慢慢来～',
  '我在充电，等我一下',
  '找到想去的网站了吗？'
]

function playFrames(img, frames, fps = 14, done) {
  let i = 0
  const step = 1000 / fps
  const tick = () => {
    img.src = frames[i]
    i += 1
    if (i < frames.length) setTimeout(tick, step)
    else if (done) done()
  }
  tick()
}

window.initMascot = function (mascotId) {
  const box = document.getElementById('mascot')
  const img = document.getElementById('mascotImg')
  if (!box || !img) return
  const id = mascotId || 'egg-a'

  // 浮动层包住图片：浮动归内层，悬停抬起归外层，互不打架
  if (!img.parentElement.classList.contains('mascot-float')) {
    const float = document.createElement('div')
    float.className = 'mascot-float'
    box.insertBefore(float, img)
    float.appendChild(img)
  }

  // 气泡
  let say = box.querySelector('.mascot-say')
  if (!say) {
    say = document.createElement('div')
    say.className = 'mascot-say'
    box.appendChild(say)
  }
  // 星星
  let sparks = box.querySelector('.sparkles')
  if (!sparks) {
    sparks = document.createElement('div')
    sparks.className = 'sparkles'
    for (let i = 0; i < 7; i++) {
      const s = document.createElement('i')
      const ang = (-140 + i * 26) * (Math.PI / 180)
      const r = 46 + (i % 3) * 14
      s.style.left = '50%'
      s.style.top = '46%'
      s.style.setProperty('--tx', Math.cos(ang) * r + 'px')
      s.style.setProperty('--ty', Math.sin(ang) * r + 'px')
      s.style.animationDelay = i * 24 + 'ms'
      sparks.appendChild(s)
    }
    box.appendChild(sparks)
  }

  // 看看有没有序列帧
  let frames = null
  let probe = 0
  const tryFrame = () => {
    const url = '/asset/mascot/anim/' + id + '/' + probe + '.png'
    const t = new Image()
    t.onload = () => {
      frames = (frames || []).concat([url])
      probe += 1
      if (probe < 40) tryFrame()
    }
    t.onerror = () => {}
    t.src = url
  }
  tryFrame()

  let busy = false
  box.addEventListener('click', () => {
    if (busy) return
    busy = true
    // 两种动作随机：原地弹跳 / 转一圈
    const actClass = Math.random() < 0.5 ? 'act' : 'act2'
    box.classList.remove('act', 'act2')
    void box.offsetWidth
    box.classList.add(actClass)
    say.textContent = MASCOT_LINES[Math.floor(Math.random() * MASCOT_LINES.length)]
    // 贴近页面顶端时气泡翻到下面
    const boxTop = box.getBoundingClientRect().top
    say.classList.toggle('below', boxTop < 52)
    say.classList.remove('on')
    void say.offsetWidth
    say.classList.add('on')

    if (frames && frames.length > 2) {
      const idle = img.getAttribute('src')
      img.style.animation = 'none'
      playFrames(img, frames, 14, () => {
        img.src = idle
        img.style.animation = ''
      })
    }

    setTimeout(() => {
      box.classList.remove('act', 'act2')
      busy = false
    }, 900)
  })
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => UI.enhanceAll())
} else {
  UI.enhanceAll()
}