param(
  [string]$IconsDir = 'icons',
  [string]$OutDir = 'assets/ui',
  [int]$Size = 96
)

Add-Type -AssemblyName System.Drawing

$code = @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Collections.Generic;

public static class EggyIcon {
  public static void Process(string src, string dst, int size) {
    using (var srcBmp = new Bitmap(src)) {
      int w = srcBmp.Width, h = srcBmp.Height;
      using (var flat = new Bitmap(w, h, PixelFormat.Format32bppArgb)) {
        using (var gg = Graphics.FromImage(flat)) { gg.DrawImage(srcBmp, 0, 0, w, h); }

        var rect = new Rectangle(0, 0, w, h);
        var data = flat.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        int stride = data.Stride;
        byte[] buf = new byte[stride * h];
        System.Runtime.InteropServices.Marshal.Copy(data.Scan0, buf, 0, buf.Length);

        bool[] seen = new bool[w * h];
        var q = new Queue<int>();
        Func<int, bool> isBg = (i) => {
          int o = (i / w) * stride + (i % w) * 4;
          int b = buf[o], g2 = buf[o + 1], r = buf[o + 2];
          int mx = Math.Max(r, Math.Max(g2, b));
          int mn = Math.Min(r, Math.Min(g2, b));
          return (mx - mn) <= 14 && mx >= 200;
        };
        for (int x = 0; x < w; x++) {
          int top = x, bot = (h - 1) * w + x;
          if (!seen[top] && isBg(top)) { seen[top] = true; q.Enqueue(top); }
          if (!seen[bot] && isBg(bot)) { seen[bot] = true; q.Enqueue(bot); }
        }
        for (int y = 0; y < h; y++) {
          int l = y * w, r2 = y * w + w - 1;
          if (!seen[l] && isBg(l)) { seen[l] = true; q.Enqueue(l); }
          if (!seen[r2] && isBg(r2)) { seen[r2] = true; q.Enqueue(r2); }
        }
        while (q.Count > 0) {
          int i = q.Dequeue();
          int px = i % w, py = i / w;
          if (px > 0) { int n = i - 1; if (!seen[n] && isBg(n)) { seen[n] = true; q.Enqueue(n); } }
          if (px < w - 1) { int n = i + 1; if (!seen[n] && isBg(n)) { seen[n] = true; q.Enqueue(n); } }
          if (py > 0) { int n = i - w; if (!seen[n] && isBg(n)) { seen[n] = true; q.Enqueue(n); } }
          if (py < h - 1) { int n = i + w; if (!seen[n] && isBg(n)) { seen[n] = true; q.Enqueue(n); } }
        }
        for (int i = 0; i < w * h; i++) {
          if (seen[i]) {
            int o = (i / w) * stride + (i % w) * 4;
            buf[o] = 0; buf[o + 1] = 0; buf[o + 2] = 0; buf[o + 3] = 0;
          }
        }
        System.Runtime.InteropServices.Marshal.Copy(buf, 0, data.Scan0, buf.Length);
        flat.UnlockBits(data);

        using (var outBmp = new Bitmap(size, size, PixelFormat.Format32bppArgb)) {
          using (var og = Graphics.FromImage(outBmp)) {
            og.Clear(Color.Transparent);
            og.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
            og.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.HighQuality;
            og.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
            og.CompositingMode = System.Drawing.Drawing2D.CompositingMode.SourceCopy;
            og.DrawImage(flat, new Rectangle(0, 0, size, size), new Rectangle(0, 0, w, h), GraphicsUnit.Pixel);
          }
          outBmp.Save(dst, ImageFormat.Png);
        }
      }
    }
  }
}
"@
Add-Type -TypeDefinition $code -ReferencedAssemblies 'System.Drawing'

$map = [ordered]@{
  '28' = '0-back';        '29' = '1-back'
  '46' = '0-forward';     '47' = '1-forward'
  '56' = '0-reload';      '57' = '1-reload'
  '26' = '0-home';        '27' = '1-home'
  '38' = '0-newtab';      '39' = '0-plus'
  '81' = '0-close';       '82' = '1-close'
  '54' = '1-minimize';    '55' = '0-minimize'
  '40' = '0-search';      '41' = '1-search'
  '50' = '0-star';        '51' = '1-star'
  '91' = '0-star-filled'; '92' = '1-star-filled'
  '48' = '0-history';     '49' = '1-history'
  '83' = '0-download';    '84' = '1-download'
  '77' = '0-more';        '78' = '1-more'
  '58' = '0-extension';   '60' = '1-extension'
  '65' = '0-pin';         '64' = '1-pin'
  '67' = '0-copy';        '68' = '1-copy'
  '59' = '0-print';       '61' = '1-print'
  '71' = '0-clean';       '72' = '1-clean'
  '69' = '0-help';        '70' = '1-help'
  '80' = '0-music';       '79' = '1-music'
  '85' = '0-page';        '86' = '1-page'
  '52' = '0-crash';       '53' = '1-crash'
  '24' = '0-terminal';    '63' = '1-terminal'
  '32' = '0-calculator';  '33' = '1-calculator'
  '89' = '0-cut';         '90' = '1-cut'
  '75' = '0-fan';         '76' = '1-fan'
  '74' = '0-screen';      '73' = '1-screen'
  '45' = '0-egg';         '43' = '1-egg'
  '66' = '1-egg-green';   '22' = '1-copy-alt'
}

$ok = 0
foreach ($num in $map.Keys) {
  $src = Join-Path $IconsDir ("new_icons_aero_ios27_pidanui ({0}).png" -f $num)
  if (-not (Test-Path -LiteralPath $src)) { continue }
  try {
    [EggyIcon]::Process((Resolve-Path -LiteralPath $src).Path, (Join-Path (Resolve-Path $OutDir).Path ($map[$num] + '.png')), $Size)
    $ok++
  } catch { "FAIL {0}: {1}" -f $num, $_.Exception.Message }
}

$menuName = [string]([char]0x83DC) + [string]([char]0x5355)
foreach ($pair in @(@(('0-' + $menuName), '0-menu'), @(('1-' + $menuName), '1-menu'))) {
  $src = Join-Path $IconsDir ($pair[0] + '.png')
  if (Test-Path -LiteralPath $src) {
    [EggyIcon]::Process((Resolve-Path -LiteralPath $src).Path, (Join-Path (Resolve-Path $OutDir).Path ($pair[1] + '.png')), $Size)
    $ok++
  }
}

"keyed {0} icons" -f $ok

# 应用图标：用 1-egg 那张蛋仔，生成 256px 给窗口/安装包用
$egg = Join-Path $IconsDir 'new_icons_aero_ios27_pidanui (43).png'
if (Test-Path -LiteralPath $egg) {
  New-Item -ItemType Directory -Force -Path 'assets/logo' | Out-Null
  New-Item -ItemType Directory -Force -Path 'build' | Out-Null
  [EggyIcon]::Process((Resolve-Path -LiteralPath $egg).Path, (Join-Path (Resolve-Path 'assets/logo').Path 'logo.png'), 256)
  [EggyIcon]::Process((Resolve-Path -LiteralPath $egg).Path, (Join-Path (Resolve-Path 'build').Path 'icon.png'), 256)
  'logo + build/icon.png (256px) ready'
}
