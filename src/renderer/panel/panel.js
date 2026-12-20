const box = document.getElementById('panel')
let items = []
let index = -1
let rows = [] // [{ i, node }]，i 是 items 里的下标，和主进程一一对应

function pick(i) {
  if (i < 0 || i >= items.length) return
  const it = items[i]
  if (!it || it.type === 'separator' || it.enabled === false) return
  if (window.eggyPanel) window.eggyPanel.pick(i)
}

function highlight(i) {
  index = i
  for (const r of rows) r.node.classList.toggle('on', r.i === i)
}

function move(dir) {
  if (!rows.length) return
  const usable = rows.filter((r) => !r.node.classList.contains('disabled'))
  if (!usable.length) return
  const at = usable.findIndex((r) => r.i === index)
  const next = usable[(at + dir + usable.length) % usable.length]
  highlight(next.i)
}

function render(list) {
  box.innerHTML = ''
  rows = []
  list.forEach((it, i) => {
    if (it.type === 'separator') {
      const sep = document.createElement('div')
      sep.className = 'msep'
      box.appendChild(sep)
      return
    }
    const row = document.createElement('div')
    row.className = 'mrow'
    if (it.enabled === false) row.classList.add('disabled')
    if (it.danger) row.classList.add('danger')

    const slot = document.createElement('div')
    slot.className = 'mslot'
    if (it.icon) {
      const img = document.createElement('img')
      img.src = it.icon
      img.alt = ''
      slot.appendChild(img)
    } else if (it.checked) {
      slot.innerHTML = '<span class="mcheck">✓</span>'
    }
    row.appendChild(slot)

    const label = document.createElement('div')
    label.className = 'mlabel'
    label.textContent = it.label || ''
    row.appendChild(label)

    if (it.accel) {
      const acc = document.createElement('div')
      acc.className = 'maccel'
      acc.textContent = it.accel
      row.appendChild(acc)
    }

    row.addEventListener('mouseenter', () => highlight(i))
    row.addEventListener('click', () => pick(i))
    box.appendChild(row)
    rows.push({ i, node: row })
  })
  const first = rows.find((r) => !r.node.classList.contains('disabled'))
  highlight(first ? first.i : -1)
}

if (window.eggyPanel) {
  window.eggyPanel.onItems((payload) => {
    items = (payload && payload.items) || []
    render(items)
    const h = Math.ceil(box.scrollHeight)
    if (h > 0) window.eggyPanel.resize(h)
  })
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault()
    if (window.eggyPanel) window.eggyPanel.close()
    return
  }
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    move(1)
    return
  }
  if (e.key === 'ArrowUp') {
    e.preventDefault()
    move(-1)
    return
  }
  if (e.key === 'Enter') {
    e.preventDefault()
    pick(index)
  }
})

window.addEventListener('blur', () => {
  // 主进程也会在 blur 时关掉，这里兜底
  if (window.eggyPanel) window.eggyPanel.close()
})
