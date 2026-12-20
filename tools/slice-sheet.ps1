param(
  [Parameter(Mandatory=$true)][string]$In,
  [Parameter(Mandatory=$true)][string]$OutDir,
  [int]$Cols = 6,
  [int]$Size = 256
)

Add-Type -AssemblyName System.Drawing

$src = [System.Drawing.Bitmap]::FromFile((Resolve-Path -LiteralPath $In))
$cellW = [int]($src.Width / $Cols)
$cellH = $src.Height

$boxes = New-Object System.Collections.ArrayList

for ($c = 0; $c -lt $Cols; $c++) {
  $x0 = $c * $cellW
  $minX = $cellW; $minY = $cellH; $maxX = -1; $maxY = -1
  for ($y = 0; $y -lt $cellH; $y++) {
    for ($x = 0; $x -lt $cellW; $x++) {
      if ($src.GetPixel($x0 + $x, $y).A -gt 16) {
        if ($x -lt $minX) { $minX = $x }
        if ($x -gt $maxX) { $maxX = $x }
        if ($y -lt $minY) { $minY = $y }
        if ($y -gt $maxY) { $maxY = $y }
      }
    }
  }
  if ($maxX -lt 0) { $maxX = $cellW - 1; $maxY = $cellH - 1; $minX = 0; $minY = 0 }
  $r = New-Object System.Drawing.Rectangle(($x0 + $minX), $minY, ($maxX - $minX + 1), ($maxY - $minY + 1))
  [void]$boxes.Add($r)
}

if (-not (Test-Path -LiteralPath $OutDir)) { New-Item -ItemType Directory -Path $OutDir -Force | Out-Null }

for ($c = 0; $c -lt $Cols; $c++) {
  $crop = $boxes[$c]
  $dst = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($dst)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  $dest = New-Object System.Drawing.Rectangle(0, 0, $Size, $Size)
  $g.DrawImage($src, $dest, $crop, [System.Drawing.GraphicsUnit]::Pixel)
  $g.Dispose()
  $out = Join-Path $OutDir ("{0}.png" -f $c)
  $dst.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
  $dst.Dispose()
}

$src.Dispose()
Write-Output "sliced $Cols frames into $OutDir at $Size px"
