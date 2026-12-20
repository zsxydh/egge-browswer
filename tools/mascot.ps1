param(
  [string]$SrcDir = 'icons/mascot-src',
  [string]$OutDir = 'assets/mascot'
)

Add-Type -AssemblyName System.Drawing

$code = @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Collections.Generic;

public static class EggyMascot {
  static Bitmap KeyWhite(Bitmap srcBmp, out Rectangle content) {
    int w = srcBmp.Width, h = srcBmp.Height;
    var flat = new Bitmap(w, h, PixelFormat.Format32bppArgb);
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
      return (mx - mn) <= 16 && mx >= 236;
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

    int minX = w, minY = h, maxX = -1, maxY = -1;
    for (int i = 0; i < w * h; i++) {
      int o = (i / w) * stride + (i % w) * 4;
      if (seen[i]) { buf[o] = 0; buf[o + 1] = 0; buf[o + 2] = 0; buf[o + 3] = 0; continue; }
      // 半透明边（抗锯齿留下的白边）压一压
      if (buf[o + 3] < 8) continue;
      int x2 = i % w, y2 = i / w;
      if (x2 < minX) minX = x2; if (x2 > maxX) maxX = x2;
      if (y2 < minY) minY = y2; if (y2 > maxY) maxY = y2;
    }
    System.Runtime.InteropServices.Marshal.Copy(buf, 0, data.Scan0, buf.Length);
    flat.UnlockBits(data);

    if (maxX < 0) { minX = 0; minY = 0; maxX = w - 1; maxY = h - 1; }
    content = Rectangle.FromLTRB(minX, minY, maxX + 1, maxY + 1);
    return flat;
  }

  static Bitmap Square(Bitmap src, Rectangle content, double padFactor) {
    int side = (int)Math.Round(Math.Max(content.Width, content.Height) * padFactor);
    int cx = content.X + content.Width / 2;
    int cy = content.Y + content.Height / 2;
    var dst = new Bitmap(side, side, PixelFormat.Format32bppArgb);
    using (var g = Graphics.FromImage(dst)) {
      g.Clear(Color.Transparent);
      g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
      g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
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
    using (var srcBmp = new Bitmap(src)) {
      Rectangle content;
      using (var keyed = KeyWhite(srcBmp, out content)) {
        using (var sq = Square(keyed, content, 1.16)) {
          Save(sq, dstAlpha, alphaSize, false);
          Save(sq, dstWhite, whiteSize, true);
        }
      }
    }
  }
}
"@
Add-Type -TypeDefinition $code -ReferencedAssemblies 'System.Drawing'

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$out = (Resolve-Path $OutDir).Path

Get-ChildItem -LiteralPath $SrcDir -Filter *.png | ForEach-Object {
  $name = $_.BaseName
  try {
    [EggyMascot]::Process(
      $_.FullName,
      (Join-Path $out ($name + '.png')),
      (Join-Path $out ($name + '-96.png')),
      256,
      96
    )
    "ok $name"
  } catch {
    "FAIL $name : $($_.Exception.Message)"
  }
}
