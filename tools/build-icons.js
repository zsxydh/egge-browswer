/**
 * 把 icons/ 里的大图缩成 assets/ui/ 里的小图标。
 * 用法：npm run icons
 *
 * 规则：只处理 1-xxx.png / 0-xxx.png 这种命名的文件，
 * 输出统一 96×96 PNG（界面显示 17px，@2x 也够清晰）。
 */
const { app, nativeImage } = require('electron')
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const SRC = path.join(ROOT, 'icons')
const OUT = path.join(ROOT, 'assets', 'ui')
const SIZE = 96

app.whenReady().then(() => {
  fs.mkdirSync(OUT, { recursive: true })

  let files = []
  try {
    files = fs.readdirSync(SRC)
  } catch {
    console.log('没有找到 icons/ 目录')
    app.quit()
    return
  }

  let done = 0
  let skipped = 0

  for (const f of files) {
    const m = /^([01])-(.+)\.(png|jpg|jpeg|webp)$/i.exec(f)
    if (!m) {
      skipped++
      continue
    }
    const img = nativeImage.createFromPath(path.join(SRC, f))
    if (img.isEmpty()) {
      console.log('读不了：' + f)
      skipped++
      continue
    }
    const size = img.getSize()
    const resized = size.width > SIZE ? img.resize({ width: SIZE, height: SIZE, quality: 'best' }) : img
    const outName = m[1] + '-' + m[2] + '.png'
    fs.writeFileSync(path.join(OUT, outName), resized.toPNG())
    console.log('✓ ' + f + '  ->  assets/ui/' + outName)
    done++
  }

  console.log('\n完成：生成 ' + done + ' 个，跳过 ' + skipped + ' 个（没按 1-xxx / 0-xxx 命名的会跳过）')
  app.quit()
})
