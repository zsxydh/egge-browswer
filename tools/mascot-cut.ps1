param(
  [string]$SrcDir = 'icons/mascot-src/cut',
  [string]$OutDir = 'assets/mascot'
)

# 处理已经是透明底的抠图：按 alpha 找主体范围 -> 裁成正方形 -> 导出 256 透明 + 96 白底
Add-Type -AssemblyName System.Drawing

$code = @"
using System;
using System.Drawing;
using System.Drawing.Imaging;

public static class EggyCut {
  static Bitmap Square(Bitmap src, double padFactor) {
    int w = src.Width, h = src.Height;
    var rect = new Rectangle(0, 0, w, h);
    var data = src.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    int stride = data.Stride;
    byte[] buf = new byte[stride * h];
    System.Runtime.InteropServices.Marshal.Copy(data.Scan0, buf, 0, buf.Length);
    src.UnlockBits(data);

    int minX = w, minY = h, maxX = -1, maxY = -1;
    for (int y = 0; y < h; y++) {
      for (int x = 0; x < w; x++) {
        int a = buf[y * stride + x * 4 + 3];
        if (a < 24) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (maxX < 0) return new Bitmap(src);

    int cw = maxX - minX + 1, ch = maxY - minY + 1;
    int side = (int)Math.Round(Math.Max(cw, ch) * padFactor);
    int cx = minX + cw / 2, cy = minY + ch / 2;

    var dst = new Bitmap(side, side, PixelFormat.Format32bppArgb);
    using (var g = Graphics.FromImage(dst)) {
      g.Clear(Color.Transparent);
      g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
      g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
      g.CompositingMode = System.Drawing.Drawing2D.CompositingMode.SourceCopy;
      g.DrawImage(src, new Rectangle(0, 0, side, side), new Rectangle(cx - side / 2, cy - side / 2, side, side), GraphicsUnit.Pixel);
    }
    return dst;
  }

  static void Save(Bitmap bmp, string dst, int size, bool whiteBg) {
    using (var outBmp = new Bitmap(size, size, PixelFormat.Format32bppArgb)) {
      using (var og = Graphics.FromImage(outBmp)) {
        og.Clear(whiteBg ? Color.White : Color.Transparent);
        og.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
        og.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.HighQuality;
        og.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
        og.CompositingMode = System.Drawing.Drawing2D.CompositingMode.SourceOver;
        og.DrawImage(bmp, new Rectangle(0, 0, size, size));
      }
      outBmp.Save(dst, ImageFormat.Png);
    }
  }

  public static void Process(string src, string dstAlpha, string dstWhite, int alphaSize, int whiteSize) {
    using (var bmp = new Bitmap(src)) {
      using (var sq = Square(bmp, 1.1)) {
        Save(sq, dstAlpha, alphaSize, false);
        Save(sq, dstWhite, whiteSize, true);
      }
    }
  }
}
"@
Add-Type -TypeDefinition $code -ReferencedAssemblies 'System.Drawing'

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$out = (Resolve-Path $OutDir).Path

# 抠图文件 -> 蛋仔 id
$map = [ordered]@{
  'p-yellow' = 'egg-a'
  'p-blue'   = 'egg-b'
  'p-pink'   = 'egg-c'
  'p-green'  = 'egg-d'
  'p-dark'   = 'egg-e'
}

foreach ($k in $map.Keys) {
  $src = Join-Path $SrcDir ($k + '.png')
  if (-not (Test-Path -LiteralPath $src)) { "miss $k"; continue }
  $id = $map[$k]
  try {
    [EggyCut]::Process(
      (Resolve-Path -LiteralPath $src).Path,
      (Join-Path $out ($id + '.png')),
      (Join-Path $out ($id + '-96.png')),
      256,
      96
    )
    "ok $id"
  } catch {
    "FAIL $id : $($_.Exception.Message)"
  }
}
