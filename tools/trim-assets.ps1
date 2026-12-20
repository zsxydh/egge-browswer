# 通用：裁掉透明边 → 按目标尺寸缩放 → 画布居中（可选留白）
# 用法：
#   powershell -File tools/trim-assets.ps1 -In a.png -Out b.png -W 64 -H 64 -Pad 0.06
#   powershell -File tools/trim-assets.ps1 -In a.png -Out b.png -W 40 -H 176
param(
  [Parameter(Mandatory = $true)][string]$In,
  [Parameter(Mandatory = $true)][string]$Out,
  [Parameter(Mandatory = $true)][int]$W,
  [Parameter(Mandatory = $true)][int]$H,
  [double]$Pad = 0.04
)

Add-Type -AssemblyName System.Drawing

$src = [System.Drawing.Bitmap]::FromFile((Resolve-Path -LiteralPath $In))
$minX = $src.Width; $minY = $src.Height; $maxX = -1; $maxY = -1
for ($y = 0; $y -lt $src.Height; $y++) {
  for ($x = 0; $x -lt $src.Width; $x++) {
    if ($src.GetPixel($x, $y).A -gt 12) {
      if ($x -lt $minX) { $minX = $x }
      if ($y -lt $minY) { $minY = $y }
      if ($x -gt $maxX) { $maxX = $x }
      if ($y -gt $maxY) { $maxY = $y }
    }
  }
}
if ($maxX -lt 0) { throw "整张图都是透明的：$In" }

$bw = $maxX - $minX + 1
$bh = $maxY - $minY + 1

$canvas = New-Object System.Drawing.Bitmap($W, $H)
$g = [System.Drawing.Graphics]::FromImage($canvas)
$g.Clear([System.Drawing.Color]::Transparent)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality

$innerW = $W * (1 - 2 * $Pad)
$innerH = $H * (1 - 2 * $Pad)
$scale = [Math]::Min($innerW / $bw, $innerH / $bh)
$dw = [int][Math]::Round($bw * $scale)
$dh = [int][Math]::Round($bh * $scale)
$dx = [int][Math]::Round(($W - $dw) / 2)
$dy = [int][Math]::Round(($H - $dh) / 2)

$dstRect = New-Object System.Drawing.Rectangle($dx, $dy, $dw, $dh)
$srcRect = New-Object System.Drawing.Rectangle($minX, $minY, $bw, $bh)
$g.DrawImage($src, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
$g.Dispose()

$outPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Out)
$dir = Split-Path -Parent $outPath
if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
$canvas.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
$canvas.Dispose()
$src.Dispose()

"$In -> $Out  ($W x $H, 内容 $bw x $bh -> $dw x $dh)"
